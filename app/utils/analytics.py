"""Hourly traffic, online-user, and network analytics for Bvpn Health.

Existing Marzban usage tables only cover Xray node usage.  Health needs SSH
and Xray separated, per-inbound Xray totals, peak online counts, and host
network totals, so the accounting jobs also write small hourly deltas here.
Rows are retained for 90 days by the analytics snapshot job.
"""

from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

import psutil
from sqlalchemy import func

from app.db import GetDB
from app.db import models as db_models


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def hour_bucket(value: Optional[datetime] = None) -> datetime:
    value = value or utcnow()
    return value.replace(minute=0, second=0, microsecond=0)


def _add_traffic(db, *, protocol: str, inbound_tag: str, user_id, value: int) -> None:
    value = int(value or 0)
    if value <= 0:
        return
    bucket = hour_bucket()
    row = (
        db.query(db_models.TrafficAnalyticsHourly)
        .filter(
            db_models.TrafficAnalyticsHourly.bucket_at == bucket,
            db_models.TrafficAnalyticsHourly.protocol == protocol,
            db_models.TrafficAnalyticsHourly.inbound_tag == inbound_tag,
            db_models.TrafficAnalyticsHourly.user_id == user_id,
        )
        .first()
    )
    if row is None:
        row = db_models.TrafficAnalyticsHourly(
            bucket_at=bucket,
            protocol=protocol,
            inbound_tag=inbound_tag,
            user_id=user_id,
            bytes=0,
        )
        db.add(row)
        db.flush()
    row.bytes = int(row.bytes or 0) + value


def record_user_traffic(protocol: str, values: Iterable[tuple[int, int]]) -> None:
    """Record ``(user_id, delta_bytes)`` rows for ssh or xray."""
    rows = [(int(user_id), int(value)) for user_id, value in values if int(value or 0) > 0]
    if not rows:
        return
    with GetDB() as db:
        for user_id, value in rows:
            _add_traffic(
                db,
                protocol=protocol,
                inbound_tag="SSH" if protocol == "ssh" else "",
                user_id=user_id,
                value=value,
            )
        db.commit()


def record_inbound_traffic(values: Iterable[tuple[str, int]]) -> None:
    rows = [(str(tag), int(value)) for tag, value in values if tag and int(value or 0) > 0]
    if not rows:
        return
    with GetDB() as db:
        for tag, value in rows:
            _add_traffic(
                db,
                protocol="xray",
                inbound_tag=tag,
                user_id=None,
                value=value,
            )
        db.commit()


def record_online_snapshot(online_users: int, ssh_sessions: int, xray_ips: int) -> None:
    bucket = hour_bucket()
    with GetDB() as db:
        row = (
            db.query(db_models.OnlineAnalyticsHourly)
            .filter(db_models.OnlineAnalyticsHourly.bucket_at == bucket)
            .first()
        )
        if row is None:
            row = db_models.OnlineAnalyticsHourly(bucket_at=bucket)
            db.add(row)
            db.flush()
        row.peak_online_users = max(int(row.peak_online_users or 0), int(online_users))
        row.peak_ssh_sessions = max(int(row.peak_ssh_sessions or 0), int(ssh_sessions))
        row.peak_xray_ips = max(int(row.peak_xray_ips or 0), int(xray_ips))
        db.commit()


def record_network_snapshot() -> None:
    """Turn host NIC counters into hourly received/sent deltas."""
    counters = psutil.net_io_counters()
    if counters is None:
        return
    current = {
        "received": int(counters.bytes_recv),
        "sent": int(counters.bytes_sent),
    }
    with GetDB() as db:
        state = db.query(db_models.AnalyticsState).filter_by(key="network_counters").first()
        previous = {}
        if state:
            try:
                previous = json.loads(state.value or "{}")
            except ValueError:
                previous = {}
        received_delta = current["received"] - int(previous.get("received") or current["received"])
        sent_delta = current["sent"] - int(previous.get("sent") or current["sent"])
        # Counter resets (reboot/interface reset) start a new baseline.
        received_delta = max(0, received_delta)
        sent_delta = max(0, sent_delta)
        if received_delta or sent_delta:
            bucket = hour_bucket()
            row = (
                db.query(db_models.NetworkAnalyticsHourly)
                .filter(db_models.NetworkAnalyticsHourly.bucket_at == bucket)
                .first()
            )
            if row is None:
                row = db_models.NetworkAnalyticsHourly(bucket_at=bucket)
                db.add(row)
                db.flush()
            row.received_bytes = int(row.received_bytes or 0) + received_delta
            row.sent_bytes = int(row.sent_bytes or 0) + sent_delta
        if state is None:
            state = db_models.AnalyticsState(key="network_counters", value="{}")
            db.add(state)
        state.value = json.dumps(current)
        db.commit()


def cleanup_analytics(days: int = 90) -> None:
    cutoff = hour_bucket() - timedelta(days=days)
    with GetDB() as db:
        for model in (
            db_models.TrafficAnalyticsHourly,
            db_models.OnlineAnalyticsHourly,
            db_models.NetworkAnalyticsHourly,
        ):
            db.query(model).filter(model.bucket_at < cutoff).delete(
                synchronize_session=False
            )
        db.commit()


def _period_start(period: str, now: datetime) -> datetime:
    if period == "today":
        return now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "7d":
        return hour_bucket(now - timedelta(days=7))
    return hour_bucket(now - timedelta(days=30))


def _series(period: str, start: datetime, now: datetime, hourly: dict[datetime, int]) -> list[dict]:
    if period == "today":
        points = [start + timedelta(hours=index) for index in range(24)]
        return [
            {
                "label": point.strftime("%H:00"),
                "bytes": int(hourly.get(point, 0)),
            }
            for point in points
            if point <= hour_bucket(now)
        ]
    days = 7 if period == "7d" else 30
    daily: dict[datetime, int] = defaultdict(int)
    for bucket, value in hourly.items():
        daily[bucket.replace(hour=0)] += int(value)
    first_day = (now - timedelta(days=days - 1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    return [
        {
            "label": (first_day + timedelta(days=index)).strftime("%d %b"),
            "bytes": int(daily.get(first_day + timedelta(days=index), 0)),
        }
        for index in range(days)
    ]


def traffic_analytics(db) -> dict:
    now = utcnow()
    result = {}
    usernames = {user.id: user.username for user in db.query(db_models.User).all()}
    for period in ("today", "7d", "30d"):
        start = _period_start(period, now)
        user_rows = (
            db.query(
                db_models.TrafficAnalyticsHourly.bucket_at,
                db_models.TrafficAnalyticsHourly.protocol,
                db_models.TrafficAnalyticsHourly.user_id,
                func.sum(db_models.TrafficAnalyticsHourly.bytes),
            )
            .filter(
                db_models.TrafficAnalyticsHourly.bucket_at >= start,
                db_models.TrafficAnalyticsHourly.user_id.isnot(None),
            )
            .group_by(
                db_models.TrafficAnalyticsHourly.bucket_at,
                db_models.TrafficAnalyticsHourly.protocol,
                db_models.TrafficAnalyticsHourly.user_id,
            )
            .all()
        )
        hourly: dict[datetime, int] = defaultdict(int)
        by_protocol = {"ssh": 0, "xray": 0}
        by_user: dict[int, int] = defaultdict(int)
        for bucket, protocol, user_id, value in user_rows:
            value = int(value or 0)
            hourly[bucket] += value
            by_protocol[protocol] = by_protocol.get(protocol, 0) + value
            if user_id is not None:
                by_user[int(user_id)] += value

        inbound_rows = (
            db.query(
                db_models.TrafficAnalyticsHourly.inbound_tag,
                func.sum(db_models.TrafficAnalyticsHourly.bytes),
            )
            .filter(
                db_models.TrafficAnalyticsHourly.bucket_at >= start,
                db_models.TrafficAnalyticsHourly.protocol == "xray",
                db_models.TrafficAnalyticsHourly.user_id.is_(None),
                db_models.TrafficAnalyticsHourly.inbound_tag != "",
            )
            .group_by(db_models.TrafficAnalyticsHourly.inbound_tag)
            .all()
        )
        peak = (
            db.query(func.max(db_models.OnlineAnalyticsHourly.peak_online_users))
            .filter(db_models.OnlineAnalyticsHourly.bucket_at >= start)
            .scalar()
        )
        top_user = None
        if by_user:
            user_id, value = max(by_user.items(), key=lambda item: item[1])
            top_user = {
                "user_id": user_id,
                "username": usernames.get(user_id, f"user-{user_id}"),
                "bytes": int(value),
            }
        result[period] = {
            "total_bytes": int(sum(by_protocol.values())),
            "ssh_bytes": int(by_protocol.get("ssh", 0)),
            "xray_bytes": int(by_protocol.get("xray", 0)),
            "inbounds": [
                {"tag": tag, "bytes": int(value or 0)}
                for tag, value in sorted(inbound_rows, key=lambda item: item[0])
            ],
            "top_user": top_user,
            "peak_online_users": int(peak or 0),
            "series": _series(period, start, now, hourly),
        }
    return result


def network_analytics(db) -> dict:
    now = utcnow()
    result = {}
    for period in ("today", "7d", "30d"):
        start = _period_start(period, now)
        received, sent = (
            db.query(
                func.sum(db_models.NetworkAnalyticsHourly.received_bytes),
                func.sum(db_models.NetworkAnalyticsHourly.sent_bytes),
            )
            .filter(db_models.NetworkAnalyticsHourly.bucket_at >= start)
            .one()
        )
        result[period] = {
            "received_bytes": int(received or 0),
            "sent_bytes": int(sent or 0),
            "total_bytes": int(received or 0) + int(sent or 0),
        }
    return result
