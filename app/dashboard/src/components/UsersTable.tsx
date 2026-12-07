import {
  Box,
  Button,
  chakra,
  Flex,
  HStack,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  TableProps,
  Text,
  Tooltip,
} from "@chakra-ui/react";
import { ReactComponent as AddFileIcon } from "assets/add_file.svg";
import { resetStrategy } from "constants/UserSettings";
import { useDashboard } from "contexts/DashboardContext";
import { t as i18nT } from "i18next";
import { FC, useEffect, useState } from "react";
import CopyToClipboard from "react-copy-to-clipboard";
import { useTranslation } from "react-i18next";
import { User } from "types/User";
import { formatBytes } from "utils/formatByte";
import { MaterialIcon } from "./MaterialIcon";
import { OnlineBadge } from "./OnlineBadge";
import { OnlineStatus } from "./OnlineStatus";
import { Pagination } from "./Pagination";
import { StatusBadge } from "./StatusBadge";

const EmptySectionIcon = chakra(AddFileIcon);

const getResetStrategy = (strategy: string): string => {
  for (let i = 0; i < resetStrategy.length; i++) {
    const entry = resetStrategy[i];
    if (entry.value === strategy) {
      return entry.title;
    }
  }
  return "No";
};

type UsageBarProps = {
  used: number;
  total: number | null;
  dataLimitResetStrategy: string | null;
  totalUsedTraffic: number;
};

const UsageBar: FC<UsageBarProps> = ({
  used,
  total,
  dataLimitResetStrategy,
  totalUsedTraffic,
}) => {
  const { t } = useTranslation();
  const isUnlimited = total === 0 || total === null;
  const pct = isUnlimited
    ? used > 0
      ? 100
      : 0
    : Math.min(((used || 0) / total) * 100, 100);
  const isReached = !isUnlimited && pct >= 100;

  return (
    <Flex direction="column" gap={1.5} maxW="320px" w="full">
      <Box
        w="full"
        h="6px"
        borderRadius="full"
        bg="#E2E7F2"
        _dark={{ bg: "#313540" }}
        overflow="hidden"
      >
        <Box
          h="full"
          borderRadius="full"
          bg={isReached ? "#E53E3E" : "#5865F2"}
          _dark={{ bg: isReached ? "#FFB4AB" : "#5865F2" }}
          w={`${pct}%`}
          minW={used > 0 && pct > 0.2 ? "6px" : undefined}
          transition="width 200ms cubic-bezier(0.2, 0, 0, 1)"
        />
      </Box>
      <Flex
        alignItems="center"
        justifyContent="space-between"
        gap={4}
        fontSize="12px"
        lineHeight="16px"
        letterSpacing="0.1px"
        color="#4A5065"
        _dark={{ color: "#C6C5D7" }}
        className="tabular-nums"
      >
        <Text as="span" whiteSpace="nowrap">
          {formatBytes(used)} /{" "}
          {isUnlimited ? (
            <Text as="span" fontFamily="system-ui">
              ∞
            </Text>
          ) : (
            formatBytes(total) +
            (dataLimitResetStrategy && dataLimitResetStrategy !== "no_reset"
              ? " " +
                t(
                  "userDialog.resetStrategy" +
                    getResetStrategy(dataLimitResetStrategy)
                )
              : "")
          )}
        </Text>
        <Text as="span" whiteSpace="nowrap">
          {t("usersTable.total")}: {formatBytes(totalUsedTraffic)}
        </Text>
      </Flex>
    </Flex>
  );
};

const ModeBadges: FC<{ user: User }> = ({ user }) => {
  const keys = Object.keys(user.proxies || {});
  const hasSSH = keys.includes("ssh");
  const hasXray = keys.some((k) => k !== "ssh");

  return (
    <HStack spacing={1.5}>
      {hasXray && (
        <HStack
          as="span"
          display="inline-flex"
          alignItems="center"
          spacing={1.5}
          px={2.5}
          py={0.5}
          borderRadius="full"
          bg="#E5E8FF"
          color="#343D9B"
          _dark={{ bg: "#3F447D", color: "#AEB4F4" }}
        >
          <MaterialIcon name="hub" size={14} />
          <Text
            as="span"
            fontSize="12px"
            lineHeight="16px"
            fontWeight="600"
            letterSpacing="0.4px"
          >
            Xray
          </Text>
        </HStack>
      )}
      {hasSSH && (
        <HStack
          as="span"
          display="inline-flex"
          alignItems="center"
          spacing={1.5}
          px={2.5}
          py={0.5}
          borderRadius="full"
          bg="#EEF1F8"
          color="#141824"
          border="1px solid #D5DAE6"
          _dark={{
            bg: "#262A35",
            color: "#DFE2F1",
            borderColor: "#454655",
          }}
        >
          <MaterialIcon name="terminal" size={14} />
          <Text
            as="span"
            fontSize="12px"
            lineHeight="16px"
            fontWeight="600"
            letterSpacing="0.4px"
          >
            SSH
          </Text>
        </HStack>
      )}
      {!hasXray && !hasSSH && (
        <Text fontSize="12px" color="#8F8FA0">
          —
        </Text>
      )}
    </HStack>
  );
};

export type SortType = {
  sort: string;
  column: string;
};

export const Sort: FC<SortType> = ({ sort, column }) => {
  if (!sort.includes(column)) return null;
  return (
    <MaterialIcon
      name={sort.startsWith("-") ? "arrow_downward" : "arrow_upward"}
      size={14}
    />
  );
};

type UsersTableProps = {} & TableProps;

const thBaseProps = {
  as: "th" as const,
  px: 5,
  py: 3,
  textTransform: "uppercase" as const,
  fontSize: "11px",
  lineHeight: "14px",
  letterSpacing: "0.5px",
  fontWeight: "600",
  color: "#4A5065",
  _dark: { color: "#C6C5D7" },
  whiteSpace: "nowrap" as const,
  userSelect: "none" as const,
};

export const UsersTable: FC<UsersTableProps> = () => {
  const {
    filters,
    users: { users, total },
    onEditingUser,
    onFilterChange,
  } = useDashboard();
  const { t } = useTranslation();

  const isFiltered =
    Boolean(filters.search && filters.search.length > 0) ||
    Boolean(filters.status) ||
    users.length !== total;

  const handleSort = (column: string) => {
    let newSort = filters.sort;
    if (newSort.includes(column)) {
      if (newSort.startsWith("-")) {
        newSort = "-created_at";
      } else {
        newSort = "-" + column;
      }
    } else {
      newSort = column;
    }
    onFilterChange({
      ...filters,
      sort: newSort,
    });
  };

  const setStatusFilter = (status?: "active" | "disabled" | "limited" | "expired" | "on_hold") => {
    onFilterChange({
      ...filters,
      offset: 0,
      status,
    });
  };

  return (
    <Flex
      as="section"
      id="users-table"
      aria-label="Users list"
      direction="column"
      gap={4}
      w="full"
    >
      <Box
        w="full"
        bg="#FFFFFF"
        border="1px solid #D5DAE6"
        _dark={{ bg: "#1B1F2A", borderColor: "#454655" }}
        borderRadius="12px"
        overflowX="auto"
      >
        <Box
          as="table"
          w="full"
          textAlign="left"
          style={{ borderCollapse: "collapse" }}
        >
          <Box
            as="thead"
            borderBottom="1px solid #D5DAE6"
            _dark={{ borderColor: "#454655" }}
          >
            <Box as="tr">
              <Box
                {...thBaseProps}
                cursor="pointer"
                onClick={() => handleSort("username")}
              >
                <HStack spacing={1}>
                  <span>{t("username")}</span>
                  <Sort sort={filters.sort} column="username" />
                </HStack>
              </Box>

              <Box {...thBaseProps}>
                <span>{t("mode", { defaultValue: "Mode" })}</span>
              </Box>

              <Box {...thBaseProps}>
                <HStack spacing={1.5}>
                  <Menu placement="bottom-start">
                    <MenuButton
                      as={Box}
                      role="button"
                      tabIndex={0}
                      cursor="pointer"
                      display="inline-flex"
                      alignItems="center"
                      _hover={{ color: "#BEC2FF" }}
                    >
                      <HStack spacing={1}>
                        <span>
                          {t("usersTable.status")}
                          {filters.status ? `: ${filters.status}` : ""}
                        </span>
                      </HStack>
                    </MenuButton>
                    <MenuList minW="140px" textTransform="none" zIndex={9999}>
                      <MenuItem onClick={() => setStatusFilter(undefined)}>
                        {t("allStatuses", { defaultValue: "All Statuses" })}
                      </MenuItem>
                      <MenuItem onClick={() => setStatusFilter("active")}>
                        {t("status.active")}
                      </MenuItem>
                      <MenuItem onClick={() => setStatusFilter("on_hold")}>
                        {t("status.on_hold")}
                      </MenuItem>
                      <MenuItem onClick={() => setStatusFilter("disabled")}>
                        {t("status.disabled")}
                      </MenuItem>
                      <MenuItem onClick={() => setStatusFilter("limited")}>
                        {t("status.limited")}
                      </MenuItem>
                      <MenuItem onClick={() => setStatusFilter("expired")}>
                        {t("status.expired")}
                      </MenuItem>
                    </MenuList>
                  </Menu>

                  <Text as="span" opacity={0.6}>
                    /
                  </Text>

                  <HStack
                    spacing={1}
                    cursor="pointer"
                    onClick={() => handleSort("expire")}
                    _hover={{ color: "#BEC2FF" }}
                  >
                    <span>
                      {t("sortByExpire", { defaultValue: "Sort by Expire" })}
                    </span>
                    <Sort sort={filters.sort} column="expire" />
                  </HStack>
                </HStack>
              </Box>

              <Box
                {...thBaseProps}
                cursor="pointer"
                onClick={() => handleSort("used_traffic")}
              >
                <HStack spacing={1}>
                  <span>{t("usersTable.dataUsage")}</span>
                  <Sort sort={filters.sort} column="used_traffic" />
                </HStack>
              </Box>

              <Box {...thBaseProps} textAlign="right">
                <Text as="span" srOnly>
                  Actions
                </Text>
              </Box>
            </Box>
          </Box>

          <Box as="tbody" id="users-table-body">
            {users?.map((user, idx) => (
              <Box
                as="tr"
                key={user.username}
                onClick={() => onEditingUser(user)}
                cursor="pointer"
                borderTop={idx === 0 ? "none" : "1px solid #D5DAE6"}
                transition="background-color 120ms ease-out"
                _hover={{ bg: "#EEF1F8" }}
                _dark={{
                  borderColor: "#454655",
                  _hover: { bg: "#262A35" },
                }}
              >
                <Box as="td" px={5} py={4} whiteSpace="nowrap">
                  <HStack spacing={2.5}>
                    <OnlineBadge lastOnline={user.online_at} />
                    <Text
                      as="span"
                      fontSize="14px"
                      lineHeight="20px"
                      fontWeight="500"
                      color="#141824"
                      _dark={{ color: "#DFE2F1" }}
                    >
                      {user.username}
                    </Text>
                    <OnlineStatus lastOnline={user.online_at} />
                  </HStack>
                </Box>

                <Box as="td" px={5} py={4} whiteSpace="nowrap">
                  <ModeBadges user={user} />
                </Box>

                <Box as="td" px={5} py={4} whiteSpace="nowrap">
                  <StatusBadge
                    expiryDate={user.expire}
                    status={user.status}
                  />
                </Box>

                <Box as="td" px={5} py={4} minW="256px">
                  <UsageBar
                    used={user.used_traffic}
                    total={user.data_limit}
                    dataLimitResetStrategy={user.data_limit_reset_strategy}
                    totalUsedTraffic={user.lifetime_used_traffic}
                  />
                </Box>

                <Box as="td" px={5} py={4} textAlign="right" whiteSpace="nowrap">
                  <ActionButtons user={user} />
                </Box>
              </Box>
            ))}

            {users.length === 0 && (
              <Box as="tr">
                <Box as="td" colSpan={5}>
                  <EmptySection isFiltered={isFiltered} />
                </Box>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      <Pagination />
    </Flex>
  );
};

type ActionButtonsProps = {
  user: User;
};

const actionBtnProps = {
  as: "button" as const,
  type: "button" as const,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  p: "6px",
  borderRadius: "8px",
  color: "#4A5065",
  transition: "all 120ms ease-out",
  _hover: {
    color: "#141824",
    bg: "#E2E7F2",
  },
  _dark: {
    color: "#C6C5D7",
    _hover: {
      color: "#DFE2F1",
      bg: "#353945",
    },
  },
};

const ActionButtons: FC<ActionButtonsProps> = ({ user }) => {
  const { setQRCode, setSubLink } = useDashboard();
  const proxyLinks = user.links.join("\r\n");
  const [copied, setCopied] = useState<[number, boolean]>([-1, false]);

  useEffect(() => {
    if (copied[1]) {
      const timer = setTimeout(() => {
        setCopied([-1, false]);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [copied]);

  const subUrl = user.subscription_url.startsWith("/")
    ? window.location.origin + user.subscription_url
    : user.subscription_url;

  return (
    <HStack
      spacing={1}
      justifyContent="flex-end"
      display="inline-flex"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <CopyToClipboard text={subUrl} onCopy={() => setCopied([0, true])}>
        <span>
          <Tooltip
            label={
              copied[0] === 0 && copied[1]
                ? i18nT("usersTable.copied")
                : i18nT("usersTable.copyLink")
            }
            placement="top"
          >
            <Box
              aria-label={`Copy subscription link for ${user.username}`}
              {...actionBtnProps}
            >
              {copied[0] === 0 && copied[1] ? (
                <Box as="span" color="#4EDEA3" display="inline-flex">
                  <MaterialIcon name="check" size={18} />
                </Box>
              ) : (
                <MaterialIcon name="link" size={18} />
              )}
            </Box>
          </Tooltip>
        </span>
      </CopyToClipboard>

      <CopyToClipboard text={proxyLinks} onCopy={() => setCopied([1, true])}>
        <span>
          <Tooltip
            label={
              copied[0] === 1 && copied[1]
                ? i18nT("usersTable.copied")
                : i18nT("usersTable.copyConfigs")
            }
            placement="top"
          >
            <Box
              aria-label={`Copy config for ${user.username}`}
              {...actionBtnProps}
            >
              {copied[0] === 1 && copied[1] ? (
                <Box as="span" color="#4EDEA3" display="inline-flex">
                  <MaterialIcon name="check" size={18} />
                </Box>
              ) : (
                <MaterialIcon name="content_copy" size={18} />
              )}
            </Box>
          </Tooltip>
        </span>
      </CopyToClipboard>

      <Tooltip label="QR Code" placement="top">
        <Box
          aria-label={`Show QR code for ${user.username}`}
          onClick={() => {
            setQRCode(user.links);
            setSubLink(user.subscription_url);
          }}
          {...actionBtnProps}
        >
          <MaterialIcon name="qr_code_2" size={18} />
        </Box>
      </Tooltip>
    </HStack>
  );
};

type EmptySectionProps = {
  isFiltered: boolean;
};

const EmptySection: FC<EmptySectionProps> = ({ isFiltered }) => {
  const { onCreateUser } = useDashboard();
  return (
    <Flex
      p={5}
      py={10}
      alignItems="center"
      direction="column"
      gap={4}
      w="full"
    >
      <EmptySectionIcon
        maxHeight="180px"
        maxWidth="180px"
        _dark={{
          'path[fill="#fff"]': {
            fill: "#171B26",
          },
          'path[fill="#f2f2f2"], path[fill="#e6e6e6"], path[fill="#ccc"]': {
            fill: "#262A35",
          },
          'circle[fill="#3182CE"]': {
            fill: "#5865F2",
          },
        }}
        _light={{
          'path[fill="#f2f2f2"], path[fill="#e6e6e6"], path[fill="#ccc"]': {
            fill: "#D5DAE6",
          },
          'circle[fill="#3182CE"]': {
            fill: "#5865F2",
          },
        }}
      />
      <Text
        fontWeight="500"
        fontSize="14px"
        color="#4A5065"
        _dark={{ color: "#C6C5D7" }}
      >
        {isFiltered
          ? i18nT("usersTable.noUserMatched")
          : i18nT("usersTable.noUser")}
      </Text>
      {!isFiltered && (
        <Button
          size="sm"
          colorScheme="primary"
          onClick={() => onCreateUser(true)}
        >
          {i18nT("createUser")}
        </Button>
      )}
    </Flex>
  );
};
