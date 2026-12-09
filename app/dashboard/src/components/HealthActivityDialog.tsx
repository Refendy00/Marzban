import {
  Accordion,
  AccordionButton,
  AccordionIcon,
  AccordionItem,
  AccordionPanel,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Progress,
  SimpleGrid,
  Spinner,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  useToast,
  VStack,
} from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import { FC, ReactNode, useCallback, useEffect, useState } from "react";
import { fetch } from "service/http";
import { MaterialIcon } from "./MaterialIcon";

type Period = "today" | "7d" | "30d";

const errorMessage = (error: any, fallback: string) =>
  error?.response?._data?.detail || error?.data?.detail || error?.message || fallback;

const formatBytes = (value?: number | null) => {
  const bytes = Number(value || 0);
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
};

const formatDuration = (seconds?: number | null) => {
  const total = Math.max(0, Number(seconds || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

const formatDate = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const Card: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <Box
    border="1px solid"
    borderColor="#D5DAE6"
    borderRadius="14px"
    p={4}
    bg="#FFFFFF"
    _dark={{ bg: "#1B1F2A", borderColor: "#32384A" }}
  >
    <Text fontWeight="700" mb={3}>
      {title}
    </Text>
    {children}
  </Box>
);

const Metric: FC<{ label: string; value: ReactNode; detail?: ReactNode; percent?: number }> = ({
  label,
  value,
  detail,
  percent,
}) => (
  <Box
    border="1px solid"
    borderColor="#D5DAE6"
    borderRadius="14px"
    p={4}
    bg="#FFFFFF"
    _dark={{ bg: "#1B1F2A", borderColor: "#32384A" }}
  >
    <Text fontSize="xs" opacity={0.65}>
      {label}
    </Text>
    <Text fontSize="xl" fontWeight="800" mt={1}>
      {value}
    </Text>
    {detail && (
      <Text fontSize="xs" opacity={0.7} mt={1}>
        {detail}
      </Text>
    )}
    {percent !== undefined && (
      <Progress value={Math.min(100, Math.max(0, percent))} size="sm" borderRadius="full" mt={3} />
    )}
  </Box>
);

const Row: FC<{ label: string; children: ReactNode }> = ({ label, children }) => (
  <Flex justifyContent="space-between" gap={4} py={2} borderBottom="1px solid" borderColor="blackAlpha.100" _dark={{ borderColor: "whiteAlpha.100" }}>
    <Text fontSize="sm" opacity={0.68}>
      {label}
    </Text>
    <Box fontSize="sm" textAlign="right" fontWeight="600">
      {children}
    </Box>
  </Flex>
);

const statusColor = (status: string) => {
  if (["online", "active", "running", "valid"].includes(status)) return "green";
  if (["cooldown", "expired", "limited", "offline", "error"].includes(status)) return "red";
  if (["expiring", "quota", "at limit"].includes(status)) return "orange";
  return "gray";
};

export const HealthActivityDialog: FC = () => {
  const { isShowingHealth, onShowingHealth } = useDashboard();
  const toast = useToast();
  const [health, setHealth] = useState<any>(null);
  const [activity, setActivity] = useState<any>(null);
  const [period, setPeriod] = useState<Period>("today");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [connectionTests, setConnectionTests] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [healthResult, activityResult] = await Promise.all([
        fetch("/health"),
        fetch("/user-activity"),
      ]);
      setHealth(healthResult);
      setActivity(activityResult);
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Failed to load Health & Activity"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (isShowingHealth) load();
  }, [isShowingHealth, load]);

  const runAction = async (key: string, action: () => Promise<any>, success: string) => {
    setBusy(key);
    try {
      const result = await action();
      toast({ title: success, status: "success", isClosable: true, position: "top" });
      return result;
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Operation failed"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setBusy("");
    }
  };

  const testConnections = () =>
    runAction(
      "test-connections",
      async () => {
        const result = await fetch("/health/test-connections", { method: "POST" });
        setConnectionTests(result);
        return result;
      },
      "Connection tests finished"
    );

  const userAction = (username: string, action: "kick" | "unblock") =>
    runAction(
      `${action}-${username}`,
      async () => {
        await fetch(`/user-activity/${action}`, {
          method: "POST",
          body: { username },
        });
        await load();
      },
      action === "kick" ? `Sessions kicked for ${username}` : `${username} unblocked`
    );

  const server = health?.server || {};
  const memory = server.memory || {};
  const disk = server.disk || {};
  const traffic = health?.traffic?.[period] || {};
  const network = server.network?.[period] || {};
  const users = health?.users || {};
  const security = health?.security || {};
  const series = traffic.series || [];
  const maxSeries = Math.max(1, ...series.map((item: any) => Number(item.bytes || 0)));

  return (
    <Modal
      isOpen={isShowingHealth}
      onClose={() => onShowingHealth(false)}
      size="6xl"
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3" w="full" maxH="calc(100vh - 32px)">
        <ModalHeader pt={6}>
          <HStack gap={2}>
            <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
              <MaterialIcon name="monitoring" size={24} />
            </Box>
            <Text fontWeight="700" fontSize="lg">
              Health & Activity
            </Text>
            {loading && <Spinner size="sm" />}
          </HStack>
        </ModalHeader>
        <ModalCloseButton mt={3} />
        <ModalBody overflowY="auto">
          <Tabs colorScheme="primary">
            <TabList>
              <Tab>Server Health & Analytics</Tab>
              <Tab>User Activity</Tab>
            </TabList>
            <TabPanels>
              <TabPanel px={0}>
                <VStack align="stretch" spacing={4}>
                  <SimpleGrid columns={{ base: 1, sm: 2, lg: 4 }} spacing={3}>
                    <Metric
                      label="CPU"
                      value={`${Number(server.cpu_percent || 0).toFixed(1)}%`}
                      detail={`${server.cpu_cores || 0} cores · Load ${(server.load_average || []).join(" / ")}`}
                      percent={Number(server.cpu_percent || 0)}
                    />
                    <Metric
                      label="RAM"
                      value={`${Number(memory.percent || 0).toFixed(1)}%`}
                      detail={`${formatBytes(memory.used)} / ${formatBytes(memory.total)} · Swap ${formatBytes(memory.swap_used)} / ${formatBytes(memory.swap_total)}`}
                      percent={Number(memory.percent || 0)}
                    />
                    <Metric
                      label="Disk"
                      value={`${Number(disk.percent || 0).toFixed(1)}%`}
                      detail={`${formatBytes(disk.free)} free / ${formatBytes(disk.total)}`}
                      percent={Number(disk.percent || 0)}
                    />
                    <Metric
                      label="Online Users"
                      value={users.online_now || 0}
                      detail={`SSH ${users.ssh_sessions || 0} sessions · Xray ${users.xray_ips || 0} IP`}
                    />
                    <Metric
                      label="Network Speed"
                      value={`↓ ${formatBytes(server.network_speed?.received_bytes_per_second)}/s`}
                      detail={`↑ ${formatBytes(server.network_speed?.sent_bytes_per_second)}/s`}
                    />
                    <Metric
                      label="VPS Uptime"
                      value={formatDuration(server.uptime_seconds)}
                      detail={server.hostname || "-"}
                    />
                    <Metric
                      label="Traffic"
                      value={formatBytes(traffic.total_bytes)}
                      detail={`SSH ${formatBytes(traffic.ssh_bytes)} · Xray ${formatBytes(traffic.xray_bytes)}`}
                    />
                    <Metric
                      label="Peak Online"
                      value={traffic.peak_online_users || 0}
                      detail={period === "today" ? "Today" : period === "7d" ? "Last 7 days" : "Last 30 days"}
                    />
                  </SimpleGrid>

                  <HStack flexWrap="wrap">
                    {(
                      [
                        ["today", "Today"],
                        ["7d", "7 Days"],
                        ["30d", "30 Days"],
                      ] as [Period, string][]
                    ).map(([value, label]) => (
                      <Button
                        key={value}
                        size="sm"
                        colorScheme={period === value ? "primary" : undefined}
                        variant={period === value ? "solid" : "outline"}
                        onClick={() => setPeriod(value)}
                      >
                        {label}
                      </Button>
                    ))}
                    <Button size="sm" variant="outline" onClick={load} isLoading={loading}>
                      Refresh
                    </Button>
                  </HStack>

                  <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={4}>
                    <Card title="Server">
                      <Row label="Hostname">{server.hostname || "-"}</Row>
                      <Row label="Operating System">{server.os || "-"}</Row>
                      <Row label="Kernel">{server.kernel || "-"}</Row>
                      <Row label="Public IP">{server.public_ip || "-"}</Row>
                      <Row label="VPS Uptime">{formatDuration(server.uptime_seconds)}</Row>
                      <Row label="Network Received">{formatBytes(network.received_bytes)}</Row>
                      <Row label="Network Sent">{formatBytes(network.sent_bytes)}</Row>
                      {server.error && <Text fontSize="sm" color="red.500" mt={2}>{server.error}</Text>}
                    </Card>

                    <Card title="Traffic Analytics">
                      <Flex alignItems="flex-end" gap={1} h="150px" pt={4} borderBottom="1px solid" borderColor="blackAlpha.200">
                        {series.map((item: any, index: number) => (
                          <Box key={`${item.label}-${index}`} flex="1" minW="4px" title={`${item.label}: ${formatBytes(item.bytes)}`}>
                            <Box
                              bg="#6D64F3"
                              borderTopRadius="5px"
                              h={`${Math.max(3, (Number(item.bytes || 0) / maxSeries) * 130)}px`}
                            />
                          </Box>
                        ))}
                      </Flex>
                      <Flex justifyContent="space-between" mt={2}>
                        <Text fontSize="xs" opacity={0.65}>{series[0]?.label || ""}</Text>
                        <Text fontSize="xs" opacity={0.65}>{series[series.length - 1]?.label || ""}</Text>
                      </Flex>
                      <Row label="Top User">
                        {traffic.top_user
                          ? `${traffic.top_user.username} · ${formatBytes(traffic.top_user.bytes)}`
                          : "-"}
                      </Row>
                      {(traffic.inbounds || []).map((item: any) => (
                        <Row key={item.tag} label={item.tag}>
                          {formatBytes(item.bytes)}
                        </Row>
                      ))}
                      {!traffic.total_bytes && (
                        <Text fontSize="xs" opacity={0.65} mt={2}>
                          Analytics starts recording after this update is deployed.
                        </Text>
                      )}
                    </Card>
                  </SimpleGrid>

                  <Card title="Services">
                    <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                      {(health?.services || []).map((service: any) => (
                        <Box key={`${service.unit || service.name}`} border="1px solid" borderColor="blackAlpha.100" borderRadius="12px" p={3} _dark={{ borderColor: "whiteAlpha.100" }}>
                          <HStack justifyContent="space-between">
                            <Text fontWeight="700">{service.name}</Text>
                            <Badge colorScheme={service.active ? "green" : "red"}>
                              {service.active ? "Online" : "Offline"}
                            </Badge>
                          </HStack>
                          <Text fontSize="xs" opacity={0.7} mt={2}>
                            {service.version ? `${service.version} · ` : ""}
                            Uptime {formatDuration(service.uptime_seconds)} · RAM {formatBytes(service.memory_bytes)}
                            {service.cpu_percent !== undefined ? ` · CPU ${service.cpu_percent}%` : ""}
                            {service.connections !== undefined ? ` · ${service.connections} connections` : ""}
                          </Text>
                          {service.inbounds?.length > 0 && (
                            <Text fontSize="xs" opacity={0.7} mt={1}>
                              {service.inbounds.map((item: any) => item.tag).join(" · ")}
                            </Text>
                          )}
                        </Box>
                      ))}
                    </SimpleGrid>
                  </Card>

                  <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={4}>
                    <Card title="Connection Tests">
                      {(connectionTests?.results || []).map((item: any) => (
                        <Row key={`${item.name}-${item.port}`} label={`${item.name} :${item.port}`}>
                          <Badge colorScheme={item.ok ? "green" : "red"}>
                            {item.ok ? "101 OK" : item.status_code || "Failed"}
                          </Badge>{" "}
                          {item.latency_ms !== null && item.latency_ms !== undefined
                            ? `${item.latency_ms} ms`
                            : ""}
                          {item.error && !item.ok ? ` · ${item.error}` : ""}
                        </Row>
                      ))}
                      {!connectionTests && (
                        <Text fontSize="sm" opacity={0.7}>
                          Test SSH, VLESS, VMess, and Trojan WebSocket routes on ports 80 and 443.
                        </Text>
                      )}
                      <Button
                        mt={3}
                        size="sm"
                        colorScheme="primary"
                        onClick={testConnections}
                        isLoading={busy === "test-connections"}
                      >
                        Test All Connections
                      </Button>
                    </Card>

                    <Card title="Users & Security">
                      <Row label="Total / Active">{users.total || 0} / {users.active || 0}</Row>
                      <Row label="Expired / Limited">{users.expired || 0} / {users.limited || 0}</Row>
                      <Row label="New Today / 30 Days">{users.new_today || 0} / {users.new_30d || 0}</Row>
                      <Row label="Expiring ≤3 Days">{users.expiring_3d || 0}</Row>
                      <Row label="Quota ≥90%">{users.quota_90 || 0}</Row>
                      <Row label="SSH Failed Logins">{security.ssh_failed_logins || 0}</Row>
                      <Row label="SSH Blocked IPs">{security.ssh_blocked_ips?.length || 0}</Row>
                      <Row label="Cooldown Users">
                        {(security.ssh_cooldown_users?.length || 0) +
                          (security.xray_cooldown_users?.length || 0)}
                      </Row>
                      <Row label="Nearest Certificate">
                        {security.nearest_certificate_days === null ||
                        security.nearest_certificate_days === undefined
                          ? "-"
                          : `${security.nearest_certificate_days} days`}
                      </Row>
                      <Row label="Latest Backup">
                        {security.latest_backup ? formatDate(security.latest_backup.created_at) : "-"}
                      </Row>
                      <Row label="Telegram">
                        <Badge colorScheme={security.telegram_connected ? "green" : "gray"}>
                          {security.telegram_connected ? "Connected" : "Not connected"}
                        </Badge>
                      </Row>
                    </Card>
                  </SimpleGrid>

                  {(health?.warnings || []).length > 0 && (
                    <Card title="Warnings">
                      <VStack align="stretch" spacing={2}>
                        {health.warnings.map((warning: any, index: number) => (
                          <HStack key={index} justifyContent="space-between" alignItems="flex-start">
                            <Box>
                              <Text fontSize="sm" fontWeight="700">{warning.title}</Text>
                              <Text fontSize="xs" opacity={0.7}>{warning.detail}</Text>
                            </Box>
                            <Badge colorScheme={warning.level === "error" ? "red" : warning.level === "warning" ? "orange" : "blue"}>
                              {warning.level}
                            </Badge>
                          </HStack>
                        ))}
                      </VStack>
                    </Card>
                  )}
                </VStack>
              </TabPanel>

              <TabPanel px={0}>
                <VStack align="stretch" spacing={4}>
                  <SimpleGrid columns={{ base: 2, lg: 4 }} spacing={3}>
                    <Metric label="Online Now" value={activity?.summary?.online_now || 0} detail={`SSH ${activity?.summary?.ssh_sessions || 0} · Xray ${activity?.summary?.xray_ips || 0} IP`} />
                    <Metric label="Cooldown" value={activity?.summary?.cooldown || 0} detail="Max IP/session" />
                    <Metric label="Expiring Soon" value={activity?.summary?.expiring_3d || 0} detail="Within 3 days" />
                    <Metric label="Quota ≥90%" value={activity?.summary?.quota_90 || 0} detail="Needs attention" />
                  </SimpleGrid>
                  <HStack>
                    <Button size="sm" variant="outline" onClick={load} isLoading={loading}>
                      Refresh
                    </Button>
                  </HStack>
                  <Accordion allowToggle>
                    {(activity?.users || []).map((user: any) => (
                      <AccordionItem
                        key={user.id}
                        border="1px solid"
                        borderColor="#D5DAE6"
                        borderRadius="14px"
                        mb={3}
                        overflow="hidden"
                        bg="#FFFFFF"
                        _dark={{ bg: "#1B1F2A", borderColor: "#32384A" }}
                      >
                        <AccordionButton px={4} py={3}>
                          <Box flex="1" textAlign="left">
                            <HStack flexWrap="wrap">
                              <Text fontWeight="800">{user.username}</Text>
                              <Badge colorScheme={statusColor(user.activity_status)}>
                                {user.activity_status}
                              </Badge>
                            </HStack>
                            <Text fontSize="xs" opacity={0.68} mt={1}>
                              {(user.protocols || []).join(" + ").toUpperCase()} · {formatBytes(user.used_traffic)}
                              {user.data_limit ? ` / ${formatBytes(user.data_limit)}` : " / Unlimited"}
                              {user.online ? ` · SSH ${user.ssh_sessions} · Xray ${user.xray_ips.length} IP` : ""}
                            </Text>
                          </Box>
                          <AccordionIcon />
                        </AccordionButton>
                        <AccordionPanel px={4} pb={4}>
                          <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} spacing={3}>
                            <Metric label="SSH Session" value={`${user.ssh_sessions}${user.ssh_session_limit ? ` / ${user.ssh_session_limit}` : ""}`} detail={user.ssh_ips.join(", ") || "No active SSH IP"} />
                            <Metric label="Xray IP" value={`${user.xray_ips.length}${user.xray_ip_limit ? ` / ${user.xray_ip_limit}` : ""}`} detail={user.xray_ips.join(", ") || "No active Xray IP"} />
                            <Metric label="Last Online" value={user.online ? "Now" : formatDate(user.online_at)} detail={`Created ${formatDate(user.created_at)}`} />
                            <Metric label="Expire" value={user.expires_at ? formatDate(user.expires_at) : "Never"} detail={user.expiring_soon ? "Expiring within 3 days" : user.status} />
                            <Metric label="Quota" value={formatBytes(user.used_traffic)} detail={user.data_limit ? `of ${formatBytes(user.data_limit)}` : "Unlimited"} />
                            <Metric label="Cooldown" value={user.cooldown_remaining_seconds ? formatDuration(user.cooldown_remaining_seconds) : "-"} detail={user.cooldown_remaining_seconds ? "Max IP/session exceeded" : "Not blocked"} />
                          </SimpleGrid>
                          <HStack mt={4} flexWrap="wrap">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => userAction(user.username, "kick")}
                              isLoading={busy === `kick-${user.username}`}
                            >
                              Kick Sessions
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => userAction(user.username, "unblock")}
                              isLoading={busy === `unblock-${user.username}`}
                            >
                              Unblock
                            </Button>
                          </HStack>
                        </AccordionPanel>
                      </AccordionItem>
                    ))}
                  </Accordion>
                  {!loading && !(activity?.users || []).length && (
                    <Text fontSize="sm" opacity={0.7}>No users yet.</Text>
                  )}
                </VStack>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </ModalBody>
        <ModalFooter>
          <Text fontSize="xs" opacity={0.6} mr="auto">
            {health?.generated_at ? `Updated ${formatDate(health.generated_at)}` : ""}
          </Text>
          <Button size="sm" variant="ghost" onClick={() => onShowingHealth(false)}>
            Close
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
