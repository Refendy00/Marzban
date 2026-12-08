import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  HStack,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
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

const StatCard: FC<{ label: string; value: ReactNode; hint?: string }> = ({
  label,
  value,
  hint,
}) => (
  <Box
    borderWidth="1px"
    borderRadius="lg"
    p={4}
    bg="blackAlpha.50"
    _dark={{ bg: "whiteAlpha.50" }}
  >
    <Text fontSize="xs" color="gray.500" textTransform="uppercase">
      {label}
    </Text>
    <Box fontSize="xl" fontWeight="bold" mt={1}>
      {value}
    </Box>
    {hint && (
      <Text fontSize="sm" color="gray.500" mt={1}>
        {hint}
      </Text>
    )}
  </Box>
);

const Section: FC<{ title: string; children: ReactNode }> = ({
  title,
  children,
}) => (
  <Box>
    <Text fontWeight="semibold" mb={3}>
      {title}
    </Text>
    {children}
  </Box>
);

const EmptyText: FC<{ children: ReactNode }> = ({ children }) => (
  <Text color="gray.500" fontSize="sm">
    {children}
  </Text>
);

export const SSHServerDialog: FC = () => {
  const { isShowingSSHServer, onShowingSSHServer } = useDashboard();
  const toast = useToast();
  const [data, setData] = useState<SSHServerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [banner, setBanner] = useState("");
  const [bannerDirty, setBannerDirty] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);
  const [kicking, setKicking] = useState("");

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

  const listeners = [
    ["SSH-WS", data?.listeners.ws],
    ["SSH TLS", data?.listeners.tls],
    ["Raw SSH", data?.listeners.raw],
    ["UDPGW", data?.listeners.udpgw_ports],
    ["Internal API", data?.listeners.internal_api],
  ].filter(([, value]) => value);

  return (
    <Modal
      isOpen={isShowingSSHServer}
      onClose={() => onShowingSSHServer(false)}
      size="4xl"
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3">
        <ModalHeader>
          <HStack>
            <MaterialIcon name="terminal" size={22} />
            <Text>SSH Server</Text>
            {data && (
              <Badge colorScheme={data.online ? "green" : "red"}>
                {data.online ? "Online" : "Offline"}
              </Badge>
            )}
          </HStack>
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          {loading && !data ? (
            <Flex justify="center" py={10}>
              <Spinner />
            </Flex>
          ) : (
            <VStack align="stretch" spacing={6}>
              {error && (
                <Alert status="error" borderRadius="md">
                  <AlertIcon />
                  {error}
                </Alert>
              )}
              {data && !data.online && (
                <Alert status="warning" borderRadius="md">
                  <AlertIcon />
                  {data.error || "SSH service tidak merespons."}
                </Alert>
              )}

              <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
                <StatCard
                  label="Status"
                  value={data?.online ? "Online" : "Offline"}
                  hint={data?.started_at ? `Sejak ${formatDateTime(data.started_at)}` : undefined}
                />
                <StatCard
                  label="Uptime"
                  value={formatDuration(data?.uptime_seconds || 0)}
                />
                <StatCard
                  label="Sesi online"
                  value={data?.sessions.total || 0}
                  hint={`${data?.sessions.users.length || 0} user`}
                />
                <StatCard
                  label="IP diblokir"
                  value={data?.auth.blocked.length || 0}
                  hint="Gagal login berulang"
                />
              </SimpleGrid>

              <Section title="Listener">
                {listeners.length ? (
                  <VStack align="stretch" spacing={2}>
                    {listeners.map(([label, value]) => (
                      <Flex key={label} justify="space-between" gap={4}>
                        <Text color="gray.500">{label}</Text>
                        <Text fontFamily="mono" textAlign="right">
                          {value}
                        </Text>
                      </Flex>
                    ))}
                  </VStack>
                ) : (
                  <EmptyText>
                    Listener tidak bisa dibaca saat SSH service offline.
                  </EmptyText>
                )}
              </Section>

              <Divider />

              <Section title="Sesi online">
                {data?.sessions.users.length ? (
                  <VStack align="stretch" spacing={3}>
                    {data.sessions.users.map((user) => (
                      <Box key={user.username} borderWidth="1px" borderRadius="lg" p={4}>
                        <Flex justify="space-between" align="center" gap={3} wrap="wrap">
                          <Box>
                            <Text fontWeight="semibold">{user.username}</Text>
                            <Text fontSize="sm" color="gray.500">
                              {user.total} sesi · pending {formatBytes(user.pending_bytes)}
                            </Text>
                          </Box>
                          <Button
                            size="sm"
                            colorScheme="red"
                            variant="outline"
                            isLoading={kicking === user.username}
                            onClick={() => kickUser(user.username)}
                          >
                            Kick
                          </Button>
                        </Flex>
                        <VStack align="stretch" spacing={1} mt={3}>
                          {user.sessions.map((session) => (
                            <Flex
                              key={session.id}
                              justify="space-between"
                              gap={3}
                              fontSize="sm"
                              wrap="wrap"
                            >
                              <Text fontFamily="mono">{session.remote_addr || "-"}</Text>
                              <Text color="gray.500">
                                {formatDateTime(session.connected_at)} · maks {session.max_ip} sesi
                              </Text>
                            </Flex>
                          ))}
                        </VStack>
                      </Box>
                    ))}
                  </VStack>
                ) : (
                  <EmptyText>Tidak ada sesi SSH yang sedang online.</EmptyText>
                )}
              </Section>

              <Divider />

              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
                <Section title="Keamanan login">
                  <Text fontSize="sm">
                    Maksimal {data?.auth.max_failed_per_minute || 5} gagal login
                    dalam {data?.auth.window_seconds || 60} detik, lalu IP
                    diblokir {formatDuration(data?.auth.block_seconds || 600)}.
                  </Text>
                  <Text fontSize="sm" color="gray.500" mt={2}>
                    Default akun SSH baru: maks 2 sesi. Nilai akhirnya tetap
                    diatur per user.
                  </Text>
                  {data?.auth.blocked.length ? (
                    <VStack align="stretch" spacing={1} mt={3}>
                      {data.auth.blocked.map((blocked) => (
                        <Flex key={blocked.ip} justify="space-between" fontSize="sm">
                          <Text fontFamily="mono">{blocked.ip}</Text>
                          <Text color="gray.500">
                            sisa {formatDuration(blocked.remaining_seconds)}
                          </Text>
                        </Flex>
                      ))}
                    </VStack>
                  ) : (
                    <EmptyText>Tidak ada IP yang sedang diblokir.</EmptyText>
                  )}
                </Section>

                <Section title="Banner SSH">
                  <FormControl>
                    <FormLabel srOnly>Banner SSH</FormLabel>
                    <Textarea
                      value={banner}
                      maxLength={4096}
                      rows={5}
                      placeholder="Selamat datang di Bvpn"
                      isDisabled={!data?.online}
                      onChange={(event) => {
                        setBanner(event.target.value);
                        setBannerDirty(true);
                      }}
                    />
                    <FormHelperText>
                      Maksimal 4096 karakter. Berlaku untuk koneksi berikutnya,
                      tanpa restart service.
                    </FormHelperText>
                  </FormControl>
                  <Button
                    mt={3}
                    colorScheme="blue"
                    isLoading={savingBanner}
                    isDisabled={!data?.online || !bannerDirty}
                    onClick={saveBanner}
                  >
                    Simpan banner
                  </Button>
                </Section>
              </SimpleGrid>
            </VStack>
          )}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={() => onShowingSSHServer(false)}>
            Tutup
          </Button>
          <Button onClick={load} isLoading={loading}>
            Refresh
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export const XrayServerDialog: FC = () => {
  const {
    isShowingXrayServer,
    onShowingXrayServer,
    onEditingHosts,
  } = useDashboard();
  const toast = useToast();
  const [data, setData] = useState<XrayServerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [restarting, setRestarting] = useState(false);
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

  const restartCore = async () => {
    if (!window.confirm("Restart Xray core sekarang? Koneksi Xray aktif akan terputus sesaat."))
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

  return (
    <Modal
      isOpen={isShowingXrayServer}
      onClose={() => onShowingXrayServer(false)}
      size="4xl"
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3">
        <ModalHeader>
          <HStack>
            <MaterialIcon name="router" size={22} />
            <Text>Xray Server</Text>
            {data && (
              <Badge colorScheme={data.online ? "green" : "red"}>
                {data.restarting ? "Restarting" : data.online ? "Online" : "Offline"}
              </Badge>
            )}
          </HStack>
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          {loading && !data ? (
            <Flex justify="center" py={10}>
              <Spinner />
            </Flex>
          ) : (
            <VStack align="stretch" spacing={6}>
              {error && (
                <Alert status="error" borderRadius="md">
                  <AlertIcon />
                  {error}
                </Alert>
              )}

              <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
                <StatCard label="Status" value={data?.online ? "Online" : "Offline"} />
                <StatCard label="Versi" value={data?.version || "-"} />
                <StatCard
                  label="User online"
                  value={data?.online_user_count || 0}
                  hint={`${data?.online_ip_count || 0} IP aktif`}
                />
                <StatCard
                  label="Cooldown"
                  value={data?.cooldown_user_count || 0}
                  hint="Melebihi batas IP"
                />
              </SimpleGrid>

              <Section title="Inbound">
                {data?.inbounds.length ? (
                  <VStack align="stretch" spacing={3}>
                    {data.inbounds.map((inbound) => (
                      <Box key={inbound.tag} borderWidth="1px" borderRadius="lg" p={4}>
                        <Flex justify="space-between" align="center" gap={3} wrap="wrap">
                          <Box>
                            <HStack>
                              <Text fontWeight="semibold">{inbound.tag}</Text>
                              <Badge>{inbound.protocol}</Badge>
                              <Badge colorScheme={inbound.reachable ? "green" : "red"}>
                                {inbound.reachable ? "Reachable" : "Unreachable"}
                              </Badge>
                            </HStack>
                            <Text fontSize="sm" color="gray.500" mt={1}>
                              {inbound.network} · TLS {inbound.tls}
                              {inbound.path ? ` · ${inbound.path}` : ""}
                            </Text>
                          </Box>
                          <Box textAlign="right">
                            <Text fontFamily="mono">
                              {inbound.listen || "0.0.0.0"}:{inbound.port || "-"}
                            </Text>
                            <Text fontSize="sm" color="gray.500">
                              {inbound.reachable
                                ? `${inbound.latency_ms ?? 0} ms`
                                : inbound.error || "Tidak merespons"}
                            </Text>
                          </Box>
                        </Flex>
                        {inbound.hosts.length > 0 && (
                          <VStack align="stretch" spacing={1} mt={3}>
                            {inbound.hosts.map((host, index) => (
                              <Flex
                                key={`${host.remark}-${index}`}
                                justify="space-between"
                                gap={3}
                                fontSize="sm"
                                wrap="wrap"
                                opacity={host.is_disabled ? 0.55 : 1}
                              >
                                <Text>{host.remark}</Text>
                                <Text fontFamily="mono" color="gray.500">
                                  {host.address}:{host.port || inbound.port || "-"} · {host.security}
                                  {host.path ? ` · ${host.path}` : ""}
                                </Text>
                              </Flex>
                            ))}
                          </VStack>
                        )}
                      </Box>
                    ))}
                  </VStack>
                ) : (
                  <EmptyText>Tidak ada inbound Xray.</EmptyText>
                )}
              </Section>

              <Divider />

              <Section title="User online & cooldown">
                {data?.online_users.length ? (
                  <VStack align="stretch" spacing={2}>
                    {data.online_users.map((user) => (
                      <Flex
                        key={user.user_id}
                        justify="space-between"
                        gap={3}
                        wrap="wrap"
                        borderWidth="1px"
                        borderRadius="lg"
                        p={3}
                      >
                        <Box>
                          <Text fontWeight="semibold">{user.username}</Text>
                          <Text fontSize="sm" color="gray.500" fontFamily="mono">
                            {user.ips.length ? user.ips.join(", ") : "Tidak ada IP aktif"}
                          </Text>
                        </Box>
                        {user.cooldown_remaining_seconds > 0 && (
                          <Badge colorScheme="orange" alignSelf="center">
                            Cooldown {formatDuration(user.cooldown_remaining_seconds)}
                          </Badge>
                        )}
                      </Flex>
                    ))}
                  </VStack>
                ) : (
                  <EmptyText>Tidak ada user Xray yang terdeteksi online.</EmptyText>
                )}
              </Section>

              <Divider />

              <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
                <Section title="DNS & routing">
                  <VStack align="stretch" spacing={2} fontSize="sm">
                    <Flex justify="space-between" gap={3}>
                      <Text color="gray.500">DNS</Text>
                      <Text textAlign="right">
                        {data?.dns_servers.length ? data.dns_servers.join(", ") : "-"}
                      </Text>
                    </Flex>
                    <Flex justify="space-between" gap={3}>
                      <Text color="gray.500">Domain strategy</Text>
                      <Text>{data?.routing_domain_strategy || "-"}</Text>
                    </Flex>
                    <Flex justify="space-between" gap={3}>
                      <Text color="gray.500">Routing rules</Text>
                      <Text>{data?.routing_rule_count || 0}</Text>
                    </Flex>
                    <Flex justify="space-between" gap={3}>
                      <Text color="gray.500">Outbound</Text>
                      <Text textAlign="right">
                        {data?.outbounds.length
                          ? data.outbounds
                              .map((outbound) => `${outbound.tag} (${outbound.protocol})`)
                              .join(", ")
                          : "-"}
                      </Text>
                    </Flex>
                  </VStack>
                </Section>

                <Section title="Node">
                  {data?.nodes.length ? (
                    <VStack align="stretch" spacing={2}>
                      {data.nodes.map((node) => (
                        <Flex key={node.id} justify="space-between" gap={3} fontSize="sm">
                          <Box>
                            <Text fontWeight="semibold">{node.name}</Text>
                            <Text color="gray.500" fontFamily="mono">
                              {node.address}:{node.port}
                            </Text>
                          </Box>
                          <Badge
                            colorScheme={node.status === "connected" ? "green" : "gray"}
                            alignSelf="center"
                          >
                            {node.status}
                          </Badge>
                        </Flex>
                      ))}
                    </VStack>
                  ) : (
                    <EmptyText>
                      Tidak ada node tambahan. Xray berjalan di panel utama.
                    </EmptyText>
                  )}
                </Section>
              </SimpleGrid>
            </VStack>
          )}
        </ModalBody>
        <ModalFooter>
          <Flex w="full" justify="space-between" gap={3} wrap="wrap">
            <HStack>
              <Button
                variant="outline"
                onClick={() => {
                  onShowingXrayServer(false);
                  onEditingHosts(true);
                }}
              >
                Host Settings
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  onShowingXrayServer(false);
                  useDashboard.setState({ isEditingCore: true });
                }}
              >
                Configuration & Logs
              </Button>
            </HStack>
            <HStack>
              <Button variant="ghost" onClick={() => onShowingXrayServer(false)}>
                Tutup
              </Button>
              <Button onClick={load} isLoading={loading}>
                Refresh
              </Button>
              <Button
                colorScheme="orange"
                onClick={restartCore}
                isLoading={restarting}
              >
                Restart Xray
              </Button>
            </HStack>
          </Flex>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
