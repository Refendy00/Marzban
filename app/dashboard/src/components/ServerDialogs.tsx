import { PagePanel, PagePanelBody } from "./PagePanel";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Collapse,
  Flex,
  Grid,
  GridItem,
  HStack,
  SimpleGrid,
  Spinner,
  Text,
  Textarea,
  VStack,
  useToast,
} from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import { FC, ReactNode, useCallback, useEffect, useState } from "react";
import { fetch } from "service/http";
import { formatBytes } from "utils/formatByte";
import { MaterialIcon } from "./MaterialIcon";

type SSHSession = {
  id: number;
  username: string;
  remote_addr: string;
  connected_at?: string | null;
  max_ip: number;
};

type SSHServerData = {
  online: boolean;
  status: string;
  started_at?: string | null;
  uptime_seconds: number;
  listeners: Record<string, string>;
  auth: {
    max_failed_per_minute: number;
    window_seconds: number;
    block_seconds: number;
    blocked: {
      ip: string;
      blocked_until?: string | null;
      remaining_seconds: number;
    }[];
  };
  banner: string;
  sessions: {
    total: number;
    users: {
      username: string;
      total: number;
      pending_bytes: number;
      sessions: SSHSession[];
    }[];
  };
  cooldown?: {
    cooldown_seconds: number;
    count: number;
    users: {
      username: string;
      ips: string[];
      cooldown_until?: string | null;
      remaining_seconds: number;
    }[];
  };
  error?: string | null;
};

type XrayServerData = {
  online: boolean;
  version?: string | null;
  restarting: boolean;
  inbounds: {
    tag: string;
    protocol: string;
    listen: string;
    port?: number | null;
    network: string;
    tls: string;
    path: string;
    reachable: boolean;
    latency_ms?: number | null;
    error?: string | null;
    hosts: {
      remark: string;
      address: string;
      port?: number | null;
      security: string;
      path?: string | null;
      sni?: string | null;
      is_disabled: boolean;
    }[];
  }[];
  online_users: {
    user_id: number;
    username: string;
    ips: string[];
    ip_count: number;
    cooldown_remaining_seconds: number;
  }[];
  online_user_count: number;
  online_ip_count: number;
  cooldown_user_count: number;
  dns_servers: string[];
  routing_domain_strategy?: string | null;
  routing_rule_count: number;
  outbounds: { tag: string; protocol: string }[];
  nodes: {
    id: number;
    name: string;
    address: string;
    port: number;
    status: string;
    xray_version?: string | null;
    message?: string | null;
  }[];
};

const formatDuration = (seconds: number) => {
  if (!seconds) return "-";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days} hari ${hours} jam`;
  if (hours) return `${hours} jam ${minutes} menit`;
  if (minutes) return `${minutes} menit`;
  return `${seconds} detik`;
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const formatTimeOnly = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
};

const formatDateOnly = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("id-ID");
};

const subCardProps = {
  bg: "#F7F8FC",
  border: "1px solid #D5DAE6",
  borderRadius: "12px",
  _dark: {
    bg: "#171B26",
    borderColor: "#32384A",
  },
};

const secondaryBtnProps = {
  h: "36px",
  px: 3.5,
  fontSize: "13px",
  fontWeight: "600",
  borderRadius: "8px",
  bg: "#FFFFFF",
  border: "1px solid #D5DAE6",
  color: "#4A5065",
  transition: "all 120ms ease-out",
  _hover: { bg: "#EEF1F8", color: "#141824" },
  _dark: {
    bg: "#1B1F2A",
    borderColor: "#32384A",
    color: "#C6C5D7",
    _hover: { bg: "#262A35", color: "#DFE2F1" },
  },
};

const refreshBtnProps = {
  h: "36px",
  px: 4,
  fontSize: "14px",
  fontWeight: "600",
  borderRadius: "8px",
  bg: "#EEF1F8",
  border: "1px solid #D5DAE6",
  color: "#141824",
  transition: "all 120ms ease-out",
  _hover: { bg: "#E2E6F0" },
  _dark: {
    bg: "#262A35",
    borderColor: "#32384A",
    color: "#DFE2F1",
    _hover: { bg: "#353945" },
  },
};

type StatusTone = "success" | "primary" | "neutral" | "error";

const iconBoxTone = (tone: StatusTone) => {
  switch (tone) {
    case "success":
      return {
        bg: "#DCFCE7",
        color: "#15803D",
        _dark: { bg: "#005236", color: "#6FFBBE" },
      };
    case "error":
      return {
        bg: "#FEE2E2",
        color: "#B91C1C",
        _dark: { bg: "#93000A", color: "#FFDAD6" },
      };
    case "primary":
      return {
        bg: "#EEF1FF",
        color: "#4338CA",
        _dark: { bg: "#3F447D", color: "#AEB4F4" },
      };
    default:
      return {
        bg: "#EEF1F8",
        color: "#4A5065",
        _dark: { bg: "#262A35", color: "#C6C5D7" },
      };
  }
};

const CompactStatCard: FC<{
  icon: string;
  tone: StatusTone;
  label: string;
  value: ReactNode;
  subtext?: string | null;
}> = ({ icon, tone, label, value, subtext }) => (
  <Flex
    {...subCardProps}
    px="14px"
    py="10px"
    align="center"
    gap={3}
    h="full"
    minW={0}
  >
    <Flex
      w="32px"
      h="32px"
      borderRadius="8px"
      align="center"
      justify="center"
      flexShrink={0}
      {...iconBoxTone(tone)}
    >
      <MaterialIcon name={icon} size={18} />
    </Flex>
    <Flex direction="column" minW={0}>
      <Text
        fontSize="11px"
        lineHeight="14px"
        letterSpacing="0.5px"
        fontWeight="600"
        textTransform="uppercase"
        color="#687086"
        _dark={{ color: "#8F8FA0" }}
      >
        {label}
      </Text>
      <Box
        fontSize="15px"
        lineHeight="22px"
        fontWeight="600"
        color="#141824"
        _dark={{ color: "#DFE2F1" }}
        className="tabular-nums"
        noOfLines={1}
      >
        {value}
      </Box>
      {subtext && (
        <Text
          fontSize="12px"
          lineHeight="16px"
          color="#687086"
          _dark={{ color: "#8F8FA0" }}
          className="tabular-nums"
          noOfLines={1}
        >
          {subtext}
        </Text>
      )}
    </Flex>
  </Flex>
);

const StatusPill: FC<{
  label: string;
  variant: "online" | "restarting" | "offline" | "neutral";
}> = ({ label, variant }) => {
  const styles =
    variant === "online"
      ? {
          bg: "#DCFCE7",
          color: "#15803D",
          _dark: { bg: "#005236", color: "#6FFBBE" },
        }
      : variant === "restarting"
      ? {
          bg: "#FFEDD5",
          color: "#C2410C",
          _dark: { bg: "#BB5A00", color: "#FFFDFF" },
        }
      : variant === "offline"
      ? {
          bg: "#FEE2E2",
          color: "#B91C1C",
          _dark: { bg: "#93000A", color: "#FFDAD6" },
        }
      : {
          bg: "#EEF1F8",
          color: "#4A5065",
          _dark: { bg: "#262A35", color: "#C6C5D7" },
        };

  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      px={2.5}
      py="2px"
      borderRadius="full"
      fontSize="11px"
      lineHeight="14px"
      letterSpacing="0.5px"
      fontWeight="600"
      textTransform="uppercase"
      {...styles}
    >
      {label}
    </Box>
  );
};

const ModalTopHeader: FC<{
  icon: string;
  title: string;
  statusPill?: ReactNode;
  onClose?: () => void;
  rightActions?: ReactNode;
}> = ({ icon, title, statusPill, onClose, rightActions }) => (
  <Flex
    px={6}
    py={4}
    align="center"
    justify="space-between"
    gap={4}
    borderBottom="1px solid #D5DAE6"
    _dark={{ borderColor: "#262C3D" }}
  >
    <HStack spacing={3}>
      <Flex
        w="36px"
        h="36px"
        borderRadius="8px"
        align="center"
        justify="center"
        flexShrink={0}
        bg="#EEF1FF"
        color="#4338CA"
        _dark={{ bg: "#3F447D", color: "#AEB4F4" }}
      >
        <MaterialIcon name={icon} size={20} />
      </Flex>
      <HStack spacing={2.5}>
        <Text
          fontFamily="heading"
          fontSize="18px"
          lineHeight="24px"
          fontWeight="600"
          color="#141824"
          _dark={{ color: "#DFE2F1" }}
        >
          {title}
        </Text>
        {statusPill}
      </HStack>
    </HStack>

    {rightActions ? (
      <HStack spacing={2}>{rightActions}</HStack>
    ) : onClose ? (
      <Box
        as="button"
        type="button"
        aria-label="Tutup"
        onClick={onClose}
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        w="36px"
        h="36px"
        borderRadius="8px"
        bg="#F3F5FA"
        border="1px solid #D5DAE6"
        color="#4A5065"
        transition="all 120ms ease-out"
        _hover={{ bg: "#E5E9F2", color: "#141824" }}
        _dark={{
          bg: "#262A35",
          borderColor: "#32384A",
          color: "#C6C5D7",
          _hover: { bg: "#353945", color: "#DFE2F1" },
        }}
      >
        <MaterialIcon name="close" size={18} />
      </Box>
    ) : null}
  </Flex>
);

export const SSHServerDialog: FC = () => {
  const { isShowingSSHServer } = useDashboard();
  const toast = useToast();
  const [data, setData] = useState<SSHServerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");
  const [bannerDirty, setBannerDirty] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);
  const [kicking, setKicking] = useState("");
  const [unblocking, setUnblocking] = useState("");
  const [expandedUser, setExpandedUser] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetch<SSHServerData>("/ssh-server");
      setData(result);
      if (!bannerDirty) setBanner(result.banner || "");
    } catch {
      setError("Gagal mengambil status SSH Server dari panel.");
    } finally {
      setLoading(false);
    }
  }, [bannerDirty]);

  useEffect(() => {
    if (isShowingSSHServer) {
      setBannerDirty(false);
      load();
    }
    // Load once when opened; refresh is manual so banner edits are not lost.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShowingSSHServer]);

  const saveBanner = async () => {
    setSavingBanner(true);
    try {
      const result = await fetch<{ banner: string }>("/ssh-server/banner", {
        method: "PUT",
        body: { banner },
      });
      setBanner(result.banner || "");
      setBannerDirty(false);
      toast({
        title: "Banner SSH disimpan",
        description: "Banner baru berlaku untuk koneksi berikutnya.",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
    } catch {
      toast({
        title: "Gagal menyimpan banner SSH",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setSavingBanner(false);
    }
  };

  const kickUser = async (username: string) => {
    if (!window.confirm(`Putuskan semua sesi SSH ${username}?`)) return;
    setKicking(username);
    try {
      await fetch("/ssh-server/kick", {
        method: "POST",
        body: { username },
      });
      toast({
        title: `Sesi SSH ${username} diputuskan`,
        status: "success",
        duration: 3000,
        isClosable: true,
      });
      await load();
    } catch {
      toast({
        title: `Gagal memutuskan sesi SSH ${username}`,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setKicking("");
    }
  };

  const clearCooldown = async (username: string) => {
    setUnblocking(username);
    try {
      await fetch("/ssh-server/unblock", {
        method: "POST",
        body: { username },
      });
      toast({
        title: `Cooldown ${username} dilepas`,
        status: "success",
        duration: 3000,
        isClosable: true,
      });
      await load();
    } catch {
      toast({
        title: `Gagal melepas cooldown ${username}`,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setUnblocking("");
    }
  };

  const listeners = [
    ["SSH-WS", data?.listeners.ws],
    ["SSH TLS", data?.listeners.tls],
    ["Raw SSH", data?.listeners.raw],
    ["UDPGW", data?.listeners.udpgw_ports],
    ["Internal API", data?.listeners.internal_api],
  ].filter(([, value]) => value);

  const startedTime = formatTimeOnly(data?.started_at);
  const startedDate = formatDateOnly(data?.started_at);

  return (
    <PagePanel isOpen={isShowingSSHServer}>
      <ModalTopHeader
        icon="terminal"
        title="SSH Server"
        statusPill={
          data ? (
            <StatusPill
              label={data.online ? "Online" : "Offline"}
              variant={data.online ? "online" : "offline"}
            />
          ) : null
        }
        rightActions={
          <Button
            {...refreshBtnProps}
            h="34px"
            px={3.5}
            fontSize="13px"
            leftIcon={<MaterialIcon name="refresh" size={17} />}
            onClick={load}
            isLoading={loading}
          >
            Refresh
          </Button>
        }
      />

      <PagePanelBody p={6}>
        {loading && !data ? (
          <Flex justify="center" py={12}>
            <Spinner color="#5865F2" />
          </Flex>
        ) : (
          <VStack align="stretch" spacing={5}>
            {error && (
              <Alert status="error" borderRadius="10px">
                <AlertIcon />
                {error}
              </Alert>
            )}
            {data && !data.online && (
              <Alert status="warning" borderRadius="10px">
                <AlertIcon />
                {data.error || "SSH service tidak merespons."}
              </Alert>
            )}

            {/* Compact Short 4-Card Status Strip */}
            <SimpleGrid columns={{ base: 2, lg: 4 }} spacing={3}>
              <CompactStatCard
                icon={data?.online ? "check_circle" : "error"}
                tone={data?.online ? "success" : "error"}
                label="Status"
                value={data?.online ? "Online" : "Offline"}
                subtext={startedTime ? `Sejak ${startedTime}` : undefined}
              />
              <CompactStatCard
                icon="schedule"
                tone="primary"
                label="Uptime"
                value={formatDuration(data?.uptime_seconds || 0)}
                subtext={startedDate}
              />
              <CompactStatCard
                icon="group"
                tone="primary"
                label="Sesi Online"
                value={data?.sessions.total || 0}
                subtext={`${data?.sessions.users.length || 0} user aktif`}
              />
              <CompactStatCard
                icon="timer"
                tone="neutral"
                label="Cooldown"
                value={data?.cooldown?.count || 0}
                subtext="Batas IP"
              />
            </SimpleGrid>

            {/* Balanced 2:1 Full-Page Grid: Sesi Online (left 2fr) + Listener & Cooldown (right 1fr) */}
            <Grid
              templateColumns={{ base: "1fr", xl: "2fr 1fr" }}
              gap={4}
              alignItems="start"
            >
              {/* Left (Wide): Sesi Online */}
              <GridItem>
                <Box {...subCardProps} p={4}>
                  <Flex justify="space-between" align="center" mb={3}>
                    <Text
                      fontSize="15px"
                      fontWeight="600"
                      lineHeight="22px"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                    >
                      Sesi Online
                    </Text>
                    <Text
                      fontSize="12px"
                      color="#687086"
                      _dark={{ color: "#8F8FA0" }}
                      className="tabular-nums"
                    >
                      {data?.sessions.total || 0} sesi aktif
                    </Text>
                  </Flex>

                  {data?.sessions.users.length ? (
                    <VStack align="stretch" spacing={2}>
                      {data.sessions.users.map((user) => {
                        const maxIp = user.sessions[0]?.max_ip;
                        const isOpen = expandedUser === user.username;
                        return (
                          <Box
                            key={user.username}
                            borderRadius="10px"
                            bg="#FFFFFF"
                            border="1px solid #D5DAE6"
                            _dark={{ bg: "#1B1F2A", borderColor: "#262C3D" }}
                            overflow="hidden"
                          >
                            <Flex
                              px={3.5}
                              py={2.5}
                              justify="space-between"
                              align="center"
                              gap={2}
                              cursor="pointer"
                              transition="background 120ms ease-out"
                              _hover={{ bg: "#F4F6FB" }}
                              _dark={{ _hover: { bg: "#232836" } }}
                              onClick={() =>
                                setExpandedUser(isOpen ? null : user.username)
                              }
                            >
                              <HStack spacing={2.5} minW={0} wrap="wrap">
                                <Box
                                  display="inline-flex"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                  transform={
                                    isOpen ? "rotate(180deg)" : "rotate(0deg)"
                                  }
                                  transition="transform 150ms ease"
                                >
                                  <MaterialIcon name="expand_more" size={18} />
                                </Box>
                                <Box
                                  w="7px"
                                  h="7px"
                                  borderRadius="full"
                                  bg="#4EDEA3"
                                  flexShrink={0}
                                />
                                <Text
                                  fontSize="14px"
                                  fontWeight="600"
                                  color="#141824"
                                  _dark={{ color: "#DFE2F1" }}
                                >
                                  {user.username}
                                </Text>
                                <Text
                                  fontSize="12px"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                  className="tabular-nums"
                                >
                                  {user.total} sesi
                                  {maxIp ? ` · maks ${maxIp} IP` : ""} · pending{" "}
                                  {formatBytes(user.pending_bytes)}
                                </Text>
                              </HStack>
                              <Button
                                size="xs"
                                px={3}
                                h="26px"
                                borderRadius="6px"
                                flexShrink={0}
                                bg="#FEE2E2"
                                color="#B91C1C"
                                _hover={{ bg: "#FECACA" }}
                                _dark={{
                                  bg: "#93000A",
                                  color: "#FFDAD6",
                                  _hover: { bg: "#B31922" },
                                }}
                                isLoading={kicking === user.username}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  kickUser(user.username);
                                }}
                              >
                                Kick
                              </Button>
                            </Flex>

                            <Collapse in={isOpen} animateOpacity>
                              {user.sessions.length > 0 && (
                                <VStack
                                  align="stretch"
                                  spacing={1.5}
                                  px={4}
                                  py={2.5}
                                  bg="#F7F8FC"
                                  borderTop="1px dashed #D5DAE6"
                                  _dark={{
                                    bg: "#161A25",
                                    borderColor: "#262C3D",
                                  }}
                                >
                                  {user.sessions.map((session) => (
                                    <Flex
                                      key={session.id}
                                      justify="space-between"
                                      align="center"
                                      gap={3}
                                      fontSize="12px"
                                    >
                                      <Text
                                        fontFamily="mono"
                                        color="#141824"
                                        _dark={{ color: "#C6C5D7" }}
                                        isTruncated
                                        title={session.remote_addr || "-"}
                                      >
                                        {session.remote_addr || "-"}
                                      </Text>
                                      <Text
                                        color="#687086"
                                        _dark={{ color: "#8F8FA0" }}
                                        whiteSpace="nowrap"
                                        flexShrink={0}
                                        className="tabular-nums"
                                      >
                                        {formatDateTime(session.connected_at)}
                                      </Text>
                                    </Flex>
                                  ))}
                                </VStack>
                              )}
                            </Collapse>
                          </Box>
                        );
                      })}
                    </VStack>
                  ) : (
                    <Text
                      fontSize="13px"
                      color="#687086"
                      _dark={{ color: "#8F8FA0" }}
                      py={2}
                    >
                      Tidak ada sesi SSH yang sedang online.
                    </Text>
                  )}
                </Box>
              </GridItem>

              {/* Right (Compact Stacked): Listener + Batas IP & Cooldown */}
              <GridItem>
                <VStack align="stretch" spacing={4}>
                  {/* Listener Card */}
                  <Box {...subCardProps} p={4}>
                    <Text
                      fontSize="15px"
                      fontWeight="600"
                      lineHeight="22px"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                      mb={3}
                    >
                      Listener
                    </Text>
                    {listeners.length ? (
                      <VStack align="stretch" spacing={2}>
                        {listeners.map(([label, value]) => (
                          <Flex
                            key={label}
                            justify="space-between"
                            align="center"
                            gap={3}
                          >
                            <Text
                              fontSize="12px"
                              color="#4A5065"
                              _dark={{ color: "#C6C5D7" }}
                            >
                              {label}
                            </Text>
                            <Text
                              fontFamily="mono"
                              fontSize="12px"
                              fontWeight="500"
                              color="#141824"
                              _dark={{ color: "#DFE2F1" }}
                              className="tabular-nums"
                              textAlign="right"
                            >
                              {value}
                            </Text>
                          </Flex>
                        ))}
                      </VStack>
                    ) : (
                      <Text
                        fontSize="12px"
                        color="#687086"
                        _dark={{ color: "#8F8FA0" }}
                      >
                        Listener tidak bisa dibaca saat SSH service offline.
                      </Text>
                    )}
                  </Box>

                  {/* Batas IP & Cooldown */}
                  <Box {...subCardProps} p={4}>
                    <Text
                      fontSize="15px"
                      fontWeight="600"
                      lineHeight="22px"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                      mb={1.5}
                    >
                      Batas IP &amp; Cooldown
                    </Text>
                    <Text
                      fontSize="12px"
                      lineHeight="17px"
                      color="#4A5065"
                      _dark={{ color: "#C6C5D7" }}
                    >
                      Jika user SSH login melebihi batas Max IP, semua sesi
                      diputus dan masuk cooldown{" "}
                      {formatDuration(data?.cooldown?.cooldown_seconds || 120)}.
                    </Text>
                    {data?.cooldown?.users?.length ? (
                      <VStack align="stretch" spacing={2} mt={2.5}>
                        {data.cooldown.users.map((item) => (
                          <Box
                            key={item.username}
                            p={2.5}
                            borderRadius="8px"
                            bg="#FFFFFF"
                            border="1px solid #D5DAE6"
                            _dark={{ bg: "#1B1F2A", borderColor: "#262C3D" }}
                          >
                            <Flex
                              justify="space-between"
                              align="center"
                              gap={2}
                            >
                              <HStack spacing={2} minW={0}>
                                <Text
                                  fontSize="12px"
                                  fontWeight="600"
                                  color="#141824"
                                  _dark={{ color: "#DFE2F1" }}
                                  isTruncated
                                >
                                  {item.username}
                                </Text>
                                <StatusPill
                                  label={`sisa ${formatDuration(
                                    item.remaining_seconds
                                  )}`}
                                  variant="restarting"
                                />
                              </HStack>
                              <Button
                                size="xs"
                                px={2.5}
                                borderRadius="6px"
                                bg="#EEF1FF"
                                color="#4338CA"
                                _hover={{ bg: "#5865F2", color: "#FFFDFF" }}
                                _dark={{
                                  bg: "#3F447D",
                                  color: "#AEB4F4",
                                  _hover: { bg: "#5865F2", color: "#FFFDFF" },
                                }}
                                isLoading={unblocking === item.username}
                                onClick={() => clearCooldown(item.username)}
                              >
                                Lepas
                              </Button>
                            </Flex>
                            {item.ips.length > 0 && (
                              <Text
                                fontFamily="mono"
                                fontSize="11px"
                                color="#687086"
                                _dark={{ color: "#8F8FA0" }}
                                mt={1}
                              >
                                {item.ips.join(", ")}
                              </Text>
                            )}
                          </Box>
                        ))}
                      </VStack>
                    ) : (
                      <Text
                        fontSize="12px"
                        lineHeight="16px"
                        color="#687086"
                        _dark={{ color: "#8F8FA0" }}
                        mt={1.5}
                      >
                        Tidak ada user SSH yang sedang cooldown.
                      </Text>
                    )}
                  </Box>
                </VStack>
              </GridItem>
            </Grid>

            {/* Banner SSH Section */}
            <Box {...subCardProps} p={4}>
              <Flex
                justify="space-between"
                align="center"
                gap={2}
                wrap="wrap"
                mb={2.5}
              >
                <Text
                  fontSize="15px"
                  fontWeight="600"
                  lineHeight="22px"
                  color="#141824"
                  _dark={{ color: "#DFE2F1" }}
                >
                  Banner SSH
                </Text>
                <Text
                  fontSize="12px"
                  color="#687086"
                  _dark={{ color: "#8F8FA0" }}
                >
                  Maksimal 4096 karakter. Berlaku tanpa restart service.
                </Text>
              </Flex>

              <Textarea
                value={banner}
                maxLength={4096}
                rows={3}
                placeholder="Selamat datang di Bvpn"
                isDisabled={!data?.online}
                aria-label="Banner SSH HTML"
                fontFamily="mono"
                fontSize="12px"
                lineHeight="16px"
                p={3}
                borderRadius="8px"
                bg="#FFFFFF"
                borderColor="#D5DAE6"
                color="#141824"
                _focus={{
                  borderColor: "#5865F2",
                  boxShadow: "0 0 0 1px #5865F2",
                }}
                _dark={{
                  bg: "#0A0E18",
                  borderColor: "#32384A",
                  color: "#DFE2F1",
                  _focus: {
                    borderColor: "#BEC2FF",
                    boxShadow: "0 0 0 1px #BEC2FF",
                  },
                }}
                onChange={(event) => {
                  setBanner(event.target.value);
                  setBannerDirty(true);
                }}
              />

              <Flex justify="flex-end" mt={2.5}>
                <Button
                  h="34px"
                  px={4}
                  fontSize="13px"
                  fontWeight="600"
                  borderRadius="8px"
                  bg="#5865F2"
                  color="#FFFFFF"
                  _hover={{ bg: "#4752D6" }}
                  _active={{ bg: "#3B45C2" }}
                  _disabled={{
                    bg: "#E2E7F2",
                    color: "#7F849C",
                    cursor: "not-allowed",
                    opacity: 0.8,
                    _dark: { bg: "#262A35", color: "#7F849C" },
                    _hover: { bg: "#E2E7F2", _dark: { bg: "#262A35" } },
                  }}
                  isLoading={savingBanner}
                  isDisabled={!data?.online || !bannerDirty}
                  onClick={saveBanner}
                >
                  Simpan banner
                </Button>
              </Flex>
            </Box>
          </VStack>
        )}
      </PagePanelBody>
    </PagePanel>
  );
};

export const XrayServerDialog: FC = () => {
  const {
    isShowingXrayServer,
    isEditingHosts,
    onEditingHosts,
  } = useDashboard();
  const toast = useToast();
  const [data, setData] = useState<XrayServerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [unblocking, setUnblocking] = useState<number | null>(null);
  const [expandedInbound, setExpandedInbound] = useState<string | null>(null);
  const [togglingHost, setTogglingHost] = useState<string>("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await fetch<XrayServerData>("/xray-server"));
    } catch {
      setError("Gagal mengambil status Xray Server dari panel.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isShowingXrayServer) load();
  }, [isShowingXrayServer, load]);

  useEffect(() => {
    if (isShowingXrayServer && !isEditingHosts) {
      load();
    }
  }, [isEditingHosts, isShowingXrayServer, load]);

  const toggleHostDisabled = async (inboundTag: string, hostIndex: number) => {
    const key = `${inboundTag}:${hostIndex}`;
    setTogglingHost(key);
    try {
      const allHosts = await fetch<Record<string, any[]>>("/hosts");
      const list = Array.isArray(allHosts?.[inboundTag])
        ? [...allHosts[inboundTag]]
        : null;
      if (!list || !list[hostIndex]) {
        throw new Error("Host tidak ditemukan");
      }
      const nextDisabled = !list[hostIndex].is_disabled;
      list[hostIndex] = { ...list[hostIndex], is_disabled: nextDisabled };
      await fetch("/hosts", {
        method: "PUT",
        body: { ...allHosts, [inboundTag]: list },
      });
      toast({
        title: nextDisabled ? "Host dinonaktifkan" : "Host diaktifkan",
        status: "success",
        duration: 2500,
        isClosable: true,
      });
      await load();
    } catch {
      toast({
        title: "Gagal mengubah status host",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setTogglingHost("");
    }
  };

  const restartCore = async () => {
    if (
      !window.confirm(
        "Restart Xray core sekarang? Koneksi Xray aktif akan terputus sesaat."
      )
    )
      return;
    setRestarting(true);
    try {
      await fetch("/core/restart", { method: "POST" });
      toast({
        title: "Xray core direstart",
        status: "success",
        duration: 3000,
        isClosable: true,
      });
      await load();
    } catch {
      toast({
        title: "Gagal restart Xray core",
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setRestarting(false);
    }
  };

  const unblockUser = async (userId: number, username: string) => {
    setUnblocking(userId);
    try {
      await fetch("/xray-server/unblock", {
        method: "POST",
        body: { user_id: userId, username },
      });
      toast({
        title: `Cooldown ${username || `user-${userId}`} dilepas`,
        status: "success",
        duration: 3000,
        isClosable: true,
      });
      await load();
    } catch {
      toast({
        title: `Gagal melepas cooldown ${username || `user-${userId}`}`,
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setUnblocking(null);
    }
  };

  const outboundSummary = data?.outbounds.length
    ? `${data.outbounds.map((o) => o.tag).join(", ")} (${data.routing_rule_count || 0} rules)`
    : "-";

  return (
    <PagePanel isOpen={isShowingXrayServer}>
        <ModalTopHeader
          icon="hub"
          title="Xray Server"
          statusPill={
            data ? (
              <StatusPill
                label={
                  data.restarting
                    ? "Restarting"
                    : data.online
                    ? "Online"
                    : "Offline"
                }
                variant={
                  data.restarting
                    ? "restarting"
                    : data.online
                    ? "online"
                    : "offline"
                }
              />
            ) : null
          }
          rightActions={
            <>
              <Button
                {...refreshBtnProps}
                h="34px"
                px={3.5}
                fontSize="13px"
                leftIcon={<MaterialIcon name="refresh" size={17} />}
                onClick={load}
                isLoading={loading}
              >
                Refresh
              </Button>
              <Button
                h="34px"
                px={3.5}
                fontSize="13px"
                fontWeight="600"
                borderRadius="8px"
                bg="#BB5A00"
                color="#FFFDFF"
                transition="all 120ms ease-out"
                _hover={{ bg: "#FFB689", color: "#512300" }}
                leftIcon={<MaterialIcon name="restart_alt" size={17} />}
                onClick={restartCore}
                isLoading={restarting}
              >
                Restart Xray
              </Button>
            </>
          }
        />

        <PagePanelBody p={6}>
          {loading && !data ? (
            <Flex justify="center" py={12}>
              <Spinner color="#5865F2" />
            </Flex>
          ) : (
            <VStack align="stretch" spacing={5}>
              {error && (
                <Alert status="error" borderRadius="10px">
                  <AlertIcon />
                  {error}
                </Alert>
              )}

              {/* Compact Short 4-Card Status Strip */}
              <SimpleGrid columns={{ base: 2, lg: 4 }} spacing={3}>
                <CompactStatCard
                  icon={data?.online ? "check_circle" : "error"}
                  tone={data?.online ? "success" : "error"}
                  label="Status"
                  value={
                    data?.restarting
                      ? "Restarting"
                      : data?.online
                      ? "Online"
                      : "Offline"
                  }
                />
                <CompactStatCard
                  icon="memory"
                  tone="primary"
                  label="Versi"
                  value={data?.version || "-"}
                />
                <CompactStatCard
                  icon="group"
                  tone="primary"
                  label="User Online"
                  value={
                    <HStack spacing={1.5} align="baseline">
                      <Text as="span">{data?.online_user_count || 0}</Text>
                      <Text
                        as="span"
                        fontSize="12px"
                        fontWeight="400"
                        color="#687086"
                        _dark={{ color: "#8F8FA0" }}
                      >
                        {data?.online_ip_count || 0} IP aktif
                      </Text>
                    </HStack>
                  }
                />
                <CompactStatCard
                  icon="timer"
                  tone="neutral"
                  label="Cooldown"
                  value={
                    <HStack spacing={1.5} align="baseline">
                      <Text as="span">{data?.cooldown_user_count || 0}</Text>
                      <Text
                        as="span"
                        fontSize="12px"
                        fontWeight="400"
                        color="#687086"
                        _dark={{ color: "#8F8FA0" }}
                      >
                        batas IP
                      </Text>
                    </HStack>
                  }
                />
              </SimpleGrid>

              {/* Inbound Listeners */}
              <VStack align="stretch" spacing={2}>
                <Text
                  fontSize="15px"
                  fontWeight="600"
                  lineHeight="22px"
                  color="#141824"
                  _dark={{ color: "#DFE2F1" }}
                >
                  Inbound
                </Text>

                {data?.inbounds.length ? (
                  <VStack align="stretch" spacing={1.5}>
                    {data.inbounds.map((inbound) => {
                      const activeHosts = inbound.hosts.filter(
                        (h) => !h.is_disabled
                      );
                      const displayHosts =
                        activeHosts.length > 0 ? activeHosts : inbound.hosts;
                      const hostSummary = (() => {
                        if (displayHosts.length === 0) return "";
                        const sameAddr = displayHosts.every(
                          (h) => h.address === displayHosts[0].address
                        );
                        if (sameAddr && displayHosts.length > 1) {
                          const portsStr = displayHosts
                            .map(
                              (h) =>
                                `:${h.port || inbound.port || "-"} (${
                                  h.security
                                })`
                            )
                            .join(", ");
                          const path =
                            displayHosts[0].path || inbound.path || "";
                          return `${displayHosts[0].address} ${portsStr}${
                            path ? ` · ${path}` : ""
                          }`;
                        }
                        return displayHosts
                          .map(
                            (h) =>
                              `${h.address}:${h.port || inbound.port || "-"} · ${
                                h.security
                              }${h.path ? ` · ${h.path}` : ""}`
                          )
                          .join(" | ");
                      })();

                      const isOpen = expandedInbound === inbound.tag;

                      return (
                        <Box
                          key={inbound.tag}
                          {...subCardProps}
                          overflow="hidden"
                        >
                          <Box
                            px={3.5}
                            py={2.5}
                            cursor="pointer"
                            transition="background 120ms ease-out"
                            _hover={{ bg: "#EEF1F8" }}
                            _dark={{ _hover: { bg: "#1E2332" } }}
                            onClick={() =>
                              setExpandedInbound(isOpen ? null : inbound.tag)
                            }
                          >
                            <Flex
                              justify="space-between"
                              align="center"
                              gap={2}
                              wrap="wrap"
                            >
                              <HStack spacing={2} wrap="wrap">
                                <Box
                                  display="inline-flex"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                  transform={
                                    isOpen ? "rotate(180deg)" : "rotate(0deg)"
                                  }
                                  transition="transform 150ms ease"
                                >
                                  <MaterialIcon name="expand_more" size={18} />
                                </Box>
                                <Text
                                  fontSize="13px"
                                  fontWeight="600"
                                  color="#141824"
                                  _dark={{ color: "#DFE2F1" }}
                                >
                                  {inbound.tag}
                                </Text>
                                <Box
                                  as="span"
                                  px={1.5}
                                  py="1px"
                                  borderRadius="4px"
                                  fontSize="10px"
                                  lineHeight="14px"
                                  letterSpacing="0.4px"
                                  fontWeight="600"
                                  textTransform="uppercase"
                                  bg="#EEF1F8"
                                  color="#4A5065"
                                  _dark={{ bg: "#262A35", color: "#C6C5D7" }}
                                >
                                  {inbound.protocol}
                                </Box>
                                <Box
                                  as="span"
                                  px={1.5}
                                  py="1px"
                                  borderRadius="4px"
                                  fontSize="10px"
                                  lineHeight="14px"
                                  letterSpacing="0.4px"
                                  fontWeight="600"
                                  textTransform="uppercase"
                                  bg={inbound.reachable ? "#DCFCE7" : "#FEE2E2"}
                                  color={
                                    inbound.reachable ? "#15803D" : "#B91C1C"
                                  }
                                  _dark={{
                                    bg: inbound.reachable
                                      ? "#005236"
                                      : "#93000A",
                                    color: inbound.reachable
                                      ? "#6FFBBE"
                                      : "#FFDAD6",
                                  }}
                                >
                                  {inbound.reachable
                                    ? "Reachable"
                                    : "Unreachable"}
                                </Box>
                                <Text
                                  fontSize="11px"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                >
                                  {inbound.hosts.length} host
                                </Text>
                              </HStack>

                              <HStack spacing={2.5}>
                                <Text
                                  fontFamily="mono"
                                  fontSize="12px"
                                  fontWeight="500"
                                  color="#141824"
                                  _dark={{ color: "#DFE2F1" }}
                                  className="tabular-nums"
                                >
                                  {inbound.listen || "0.0.0.0"}:
                                  {inbound.port || "-"}
                                </Text>
                                <Text
                                  fontSize="11px"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                  className="tabular-nums"
                                >
                                  {inbound.reachable
                                    ? `${inbound.latency_ms ?? 0} ms`
                                    : inbound.error || "Tidak merespons"}
                                </Text>
                                <Button
                                  size="xs"
                                  h="24px"
                                  px={2.5}
                                  borderRadius="6px"
                                  bg="#EEF1FF"
                                  color="#4338CA"
                                  _hover={{ bg: "#5865F2", color: "#FFFFFF" }}
                                  _dark={{
                                    bg: "#282E5C",
                                    color: "#BEC2FF",
                                    _hover: { bg: "#5865F2", color: "#FFFFFF" },
                                  }}
                                  leftIcon={<MaterialIcon name="edit" size={13} />}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditingHosts(true);
                                  }}
                                >
                                  Edit Host
                                </Button>
                              </HStack>
                            </Flex>

                            <Flex
                              justify="space-between"
                              align="center"
                              gap={2}
                              wrap="wrap"
                              mt={1}
                              pl="26px"
                              color="#687086"
                              _dark={{ color: "#8F8FA0" }}
                            >
                              <Text fontSize="11px">
                                {inbound.network} · TLS {inbound.tls}
                                {inbound.path ? ` · ${inbound.path}` : ""}
                              </Text>
                              {hostSummary && (
                                <Text
                                  fontFamily="mono"
                                  fontSize="11px"
                                  noOfLines={1}
                                >
                                  {hostSummary}
                                </Text>
                              )}
                            </Flex>
                          </Box>

                          <Collapse in={isOpen} animateOpacity>
                            <Box
                              px={4}
                              py={2.5}
                              bg="#FFFFFF"
                              borderTop="1px dashed #D5DAE6"
                              _dark={{
                                bg: "#1B1F2A",
                                borderColor: "#262C3D",
                              }}
                            >
                              {inbound.hosts.length > 0 ? (
                                <VStack align="stretch" spacing={2}>
                                  {inbound.hosts.map((host, idx) => {
                                    const key = `${inbound.tag}:${idx}`;
                                    return (
                                      <Flex
                                        key={`${host.remark}-${idx}`}
                                        justify="space-between"
                                        align="center"
                                        gap={3}
                                        wrap="wrap"
                                        opacity={host.is_disabled ? 0.55 : 1}
                                      >
                                        <Box minW={0}>
                                          <Text
                                            fontSize="12px"
                                            fontWeight="600"
                                            color="#141824"
                                            _dark={{ color: "#DFE2F1" }}
                                            noOfLines={1}
                                          >
                                            {host.remark || "(tanpa remark)"}
                                          </Text>
                                          <Text
                                            fontFamily="mono"
                                            fontSize="11px"
                                            color="#687086"
                                            _dark={{ color: "#8F8FA0" }}
                                          >
                                            {host.address}:
                                            {host.port || inbound.port || "-"} ·{" "}
                                            {host.security}
                                            {host.path ? ` · ${host.path}` : ""}
                                          </Text>
                                        </Box>

                                        <Button
                                          size="xs"
                                          h="24px"
                                          px={2.5}
                                          borderRadius="full"
                                          fontSize="11px"
                                          fontWeight="600"
                                          bg={
                                            host.is_disabled
                                              ? "#EEF1F8"
                                              : "#DCFCE7"
                                          }
                                          color={
                                            host.is_disabled
                                              ? "#4A5065"
                                              : "#15803D"
                                          }
                                          _hover={{ opacity: 0.85 }}
                                          _dark={{
                                            bg: host.is_disabled
                                              ? "#262A35"
                                              : "#005236",
                                            color: host.is_disabled
                                              ? "#8F8FA0"
                                              : "#6FFBBE",
                                          }}
                                          isLoading={togglingHost === key}
                                          onClick={() =>
                                            toggleHostDisabled(inbound.tag, idx)
                                          }
                                        >
                                          {host.is_disabled
                                            ? "Nonaktif"
                                            : "Aktif"}
                                        </Button>
                                      </Flex>
                                    );
                                  })}
                                </VStack>
                              ) : (
                                <Text
                                  fontSize="12px"
                                  color="#687086"
                                  _dark={{ color: "#8F8FA0" }}
                                >
                                  Belum ada host dikonfigurasi untuk inbound ini.
                                </Text>
                              )}
                            </Box>
                          </Collapse>
                        </Box>
                      );
                    })}
                  </VStack>
                ) : (
                  <Text
                    fontSize="12px"
                    color="#687086"
                    _dark={{ color: "#8F8FA0" }}
                  >
                    Tidak ada inbound Xray.
                  </Text>
                )}
              </VStack>

              {/* DNS & Routing + Node & Sesi */}
              <Grid
                templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }}
                gap={4}
              >
                <GridItem colSpan={{ base: 1, md: 2 }}>
                  <Box {...subCardProps} p={4} h="full">
                    <Text
                      fontSize="15px"
                      fontWeight="600"
                      lineHeight="22px"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                      mb={2}
                    >
                      DNS &amp; routing
                    </Text>
                    <VStack align="stretch" spacing={1.5}>
                      <Flex
                        justify="space-between"
                        align="center"
                        gap={3}
                        wrap="wrap"
                      >
                        <Text
                          fontSize="12px"
                          color="#687086"
                          _dark={{ color: "#8F8FA0" }}
                        >
                          DNS
                        </Text>
                        <Text
                          fontFamily="mono"
                          fontSize="12px"
                          fontWeight="500"
                          color="#141824"
                          _dark={{ color: "#DFE2F1" }}
                          textAlign="right"
                          wordBreak="break-all"
                        >
                          {data?.dns_servers.length
                            ? data.dns_servers.join(", ")
                            : "-"}
                        </Text>
                      </Flex>
                      <Flex justify="space-between" align="center" gap={3}>
                        <Text
                          fontSize="12px"
                          color="#687086"
                          _dark={{ color: "#8F8FA0" }}
                        >
                          Domain strategy
                        </Text>
                        <Text
                          fontFamily="mono"
                          fontSize="12px"
                          fontWeight="500"
                          color="#141824"
                          _dark={{ color: "#DFE2F1" }}
                        >
                          {data?.routing_domain_strategy || "-"}
                        </Text>
                      </Flex>
                      <Flex
                        justify="space-between"
                        align="center"
                        gap={3}
                        wrap="wrap"
                      >
                        <Text
                          fontSize="12px"
                          color="#687086"
                          _dark={{ color: "#8F8FA0" }}
                        >
                          Outbound
                        </Text>
                        <Text
                          fontFamily="mono"
                          fontSize="12px"
                          fontWeight="500"
                          color="#141824"
                          _dark={{ color: "#DFE2F1" }}
                          textAlign="right"
                        >
                          {outboundSummary}
                        </Text>
                      </Flex>
                    </VStack>
                  </Box>
                </GridItem>

                <GridItem colSpan={1}>
                  <Box {...subCardProps} p={4} h="full">
                    <Text
                      fontSize="15px"
                      fontWeight="600"
                      lineHeight="22px"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                      mb={2}
                    >
                      Node &amp; Sesi
                    </Text>

                    {data?.nodes.length ? (
                      <VStack align="stretch" spacing={1.5} mb={2.5}>
                        {data.nodes.map((node) => (
                          <Flex
                            key={node.id}
                            justify="space-between"
                            align="center"
                            gap={2}
                            fontSize="12px"
                          >
                            <Box minW={0}>
                              <Text
                                fontWeight="600"
                                color="#141824"
                                _dark={{ color: "#DFE2F1" }}
                                noOfLines={1}
                              >
                                {node.name}
                              </Text>
                              <Text
                                fontFamily="mono"
                                fontSize="11px"
                                color="#687086"
                                _dark={{ color: "#8F8FA0" }}
                                noOfLines={1}
                              >
                                {node.address}:{node.port}
                              </Text>
                            </Box>
                            <StatusPill
                              label={node.status}
                              variant={
                                node.status === "connected"
                                  ? "online"
                                  : "neutral"
                              }
                            />
                          </Flex>
                        ))}
                      </VStack>
                    ) : (
                      <Text
                        fontSize="12px"
                        lineHeight="16px"
                        color="#4A5065"
                        _dark={{ color: "#C6C5D7" }}
                        mb={2}
                      >
                        Xray berjalan di panel utama (tanpa node tambahan).
                      </Text>
                    )}

                    {data?.online_users.length ? (
                      <VStack align="stretch" spacing={1.5}>
                        {data.online_users.map((user) => (
                          <Box
                            key={user.user_id}
                            p={2}
                            borderRadius="8px"
                            bg="#FFFFFF"
                            border="1px solid #D5DAE6"
                            _dark={{ bg: "#1B1F2A", borderColor: "#32384A" }}
                          >
                            <Flex
                              justify="space-between"
                              align="center"
                              gap={2}
                            >
                              <Text
                                fontSize="12px"
                                fontWeight="600"
                                color="#141824"
                                _dark={{ color: "#DFE2F1" }}
                              >
                                {user.username}
                              </Text>
                              {user.cooldown_remaining_seconds > 0 && (
                                <HStack spacing={1.5}>
                                  <StatusPill
                                    label={`Cooldown ${formatDuration(
                                      user.cooldown_remaining_seconds
                                    )}`}
                                    variant="restarting"
                                  />
                                  <Button
                                    size="xs"
                                    px={2}
                                    borderRadius="6px"
                                    bg="#EEF1FF"
                                    color="#4338CA"
                                    _hover={{ bg: "#5865F2", color: "#FFFDFF" }}
                                    _dark={{
                                      bg: "#3F447D",
                                      color: "#AEB4F4",
                                      _hover: {
                                        bg: "#5865F2",
                                        color: "#FFFDFF",
                                      },
                                    }}
                                    isLoading={unblocking === user.user_id}
                                    onClick={() =>
                                      unblockUser(user.user_id, user.username)
                                    }
                                  >
                                    Lepas
                                  </Button>
                                </HStack>
                              )}
                            </Flex>
                            <Text
                              fontFamily="mono"
                              fontSize="11px"
                              color="#687086"
                              _dark={{ color: "#8F8FA0" }}
                              mt={0.5}
                            >
                              {user.ips.length
                                ? user.ips.join(", ")
                                : "Tidak ada IP aktif"}
                            </Text>
                          </Box>
                        ))}
                      </VStack>
                    ) : (
                      <Text
                        fontSize="12px"
                        lineHeight="16px"
                        color="#687086"
                        _dark={{ color: "#8F8FA0" }}
                      >
                        Tidak ada user Xray yang terdeteksi online.
                      </Text>
                    )}
                  </Box>
                </GridItem>
              </Grid>
            </VStack>
          )}
        </PagePanelBody>
      </PagePanel>
  );
};
