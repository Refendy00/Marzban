import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Flex,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalOverlay,
  SimpleGrid,
  Spinner,
  Switch,
  Text,
  VStack,
  useToast,
} from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import { FC, useCallback, useEffect, useState } from "react";
import { fetch } from "service/http";
import { HostsSettingsForm } from "./HostsDialog";
import { MaterialIcon } from "./MaterialIcon";

type DomainCertificate = {
  domain: string;
  roles: string[];
  sources: string[];
  dns_addresses: string[];
  certificate_status: "valid" | "expiring" | "expired" | "error";
  issuer?: string | null;
  not_before?: string | null;
  not_after?: string | null;
  days_remaining?: number | null;
  certificate_domains: string[];
  renewal_due: boolean;
  error?: string | null;
};

type DomainData = {
  domains: DomainCertificate[];
  auto_renew: boolean;
  renew_before_days: number;
  last_check_at?: string | null;
  last_renew_at?: string | null;
  last_result?: string | null;
  next_auto_check_at?: string | null;
  certificate_manager: {
    available: boolean;
    provider: string;
    error?: string | null;
  };
};

type DomainManagerInbound = {
  tag: string;
  protocol: string;
  network: string;
  tls: string;
  path: string;
  port?: number | null;
  domain: string;
  nginx_managed: boolean;
};

type DomainManagerData = {
  panel_domain: string;
  panel_alias_domain?: string | null;
  ssh_domain: string;
  inbounds: DomainManagerInbound[];
  dns_addresses: Record<string, string[]>;
  nginx_available: boolean;
  warnings: string[];
  updated_at?: string | null;
  last_result?: string | null;
};

type DomainManagerPreview = {
  changes: string[];
  warnings: string[];
  errors: string[];
  dns_addresses: Record<string, string[]>;
  can_apply: boolean;
};

type DomainManagerApplyResponse = {
  changes: string[];
  warnings: string[];
  new_panel_url: string;
};

type RenewResponse = {
  results: {
    domain: string;
    status: string;
    message: string;
    not_after?: string | null;
  }[];
};

const cardProps = {
  bg: "#F7F8FC",
  border: "1px solid #D5DAE6",
  borderRadius: "12px",
  _dark: {
    bg: "#171B26",
    borderColor: "#32384A",
  },
};

const buttonProps = {
  h: "36px",
  px: 4,
  fontSize: "13px",
  fontWeight: "600",
  borderRadius: "8px",
};

const formatDate = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
};

const statusStyle = (status: DomainCertificate["certificate_status"]) => {
  if (status === "valid") {
    return {
      label: "Valid",
      bg: "#DCFCE7",
      color: "#15803D",
      _dark: { bg: "#005236", color: "#6FFBBE" },
    };
  }
  if (status === "expiring") {
    return {
      label: "Segera kedaluwarsa",
      bg: "#FFEDD5",
      color: "#C2410C",
      _dark: { bg: "#BB5A00", color: "#FFFDFF" },
    };
  }
  return {
    label: status === "expired" ? "Kedaluwarsa" : "Error",
    bg: "#FEE2E2",
    color: "#B91C1C",
    _dark: { bg: "#93000A", color: "#FFDAD6" },
  };
};

export const DomainDialog: FC = () => {
  const { isShowingDomain, onShowingDomain } = useDashboard();
  const toast = useToast();
  const [tab, setTab] = useState<"manager" | "hosts" | "ssl">("manager");
  const [data, setData] = useState<DomainData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [renewing, setRenewing] = useState("");
  const [savingAuto, setSavingAuto] = useState(false);
  const [manager, setManager] = useState<DomainManagerData | null>(null);
  const [managerLoading, setManagerLoading] = useState(false);
  const [managerError, setManagerError] = useState("");
  const [panelDomain, setPanelDomain] = useState("");
  const [sshDomain, setSshDomain] = useState("");
  const [inboundDomains, setInboundDomains] = useState<Record<string, string>>({});
  const [keepPanelAlias, setKeepPanelAlias] = useState(true);
  const [preview, setPreview] = useState<DomainManagerPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await fetch<DomainData>("/domain-certificates"));
    } catch {
      setError("Gagal mengambil status domain dan SSL certificate.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadManager = useCallback(async () => {
    setManagerLoading(true);
    setManagerError("");
    try {
      const result = await fetch<DomainManagerData>("/domain-manager");
      setManager(result);
      setPanelDomain(result.panel_domain);
      setSshDomain(result.ssh_domain);
      setInboundDomains(
        Object.fromEntries(result.inbounds.map((item) => [item.tag, item.domain]))
      );
      setPreview(null);
    } catch {
      setManagerError("Failed to load Domain Manager.");
    } finally {
      setManagerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isShowingDomain) {
      setTab("manager");
      load();
      loadManager();
    }
  }, [isShowingDomain, load, loadManager]);

  const managerPayload = () => ({
    panel_domain: panelDomain.trim(),
    ssh_domain: sshDomain.trim(),
    inbound_domains: Object.fromEntries(
      Object.entries(inboundDomains).map(([tag, domain]) => [tag, domain.trim()])
    ),
    keep_panel_alias: keepPanelAlias,
  });

  const previewManager = async () => {
    setPreviewing(true);
    try {
      const result = await fetch<DomainManagerPreview>("/domain-manager/preview", {
        method: "POST",
        body: managerPayload(),
      });
      setPreview(result);
      return result;
    } catch (err: any) {
      toast({
        title: "Preview failed",
        description:
          err?.response?._data?.detail || err?.data?.detail || "Please check the domains and try again.",
        status: "error",
        duration: 6000,
        isClosable: true,
        position: "top",
      });
      return null;
    } finally {
      setPreviewing(false);
    }
  };

  const applyManager = async () => {
    const currentPreview = preview || (await previewManager());
    if (!currentPreview) return;
    if (!currentPreview.can_apply) {
      toast({
        title: "Domains cannot be applied yet",
        description: currentPreview.errors.join("\n"),
        status: "error",
        duration: 8000,
        isClosable: true,
        position: "top",
      });
      return;
    }
    const summary = currentPreview.changes.length
      ? currentPreview.changes.join("\n")
      : "No domain changes. Host Settings, Core Configuration, and Nginx will be synchronized.";
    if (
      !window.confirm(
        `${summary}\n\nApply these domains to Host Settings, Core Configuration, and Nginx?`
      )
    ) {
      return;
    }
    setApplying(true);
    try {
      const result = await fetch<DomainManagerApplyResponse>("/domain-manager/apply", {
        method: "POST",
        body: managerPayload(),
      });
      toast({
        title: "Domains applied",
        description: result.changes.length
          ? `${result.changes.join("\n")}\nPanel: ${result.new_panel_url}`
          : `Configuration synchronized. Panel: ${result.new_panel_url}`,
        status: "success",
        duration: 10000,
        isClosable: true,
        position: "top",
      });
      await Promise.all([loadManager(), load()]);
    } catch (err: any) {
      toast({
        title: "Apply domains failed",
        description:
          err?.response?._data?.detail || err?.data?.detail || "The previous configuration was restored when possible.",
        status: "error",
        duration: 9000,
        isClosable: true,
        position: "top",
      });
    } finally {
      setApplying(false);
    }
  };

  const renew = async (domain?: string) => {
    const target = domain || "semua domain";
    if (
      !window.confirm(
        `Periksa dan renew certificate ${target} yang sudah masuk masa renew? Certificate yang masih aman akan dilewati.`
      )
    ) {
      return;
    }
    setRenewing(domain || "all");
    try {
      const result = await fetch<RenewResponse>("/domain-certificates/renew", {
        method: "POST",
        body: domain ? { domain } : {},
      });
      const failed = result.results.filter((item) => item.status === "failed");
      toast({
        title: failed.length
          ? "Sebagian renew gagal"
          : "Pemeriksaan certificate selesai",
        description: result.results
          .map((item) => `${item.domain}: ${item.message}`)
          .join("\n"),
        status: failed.length ? "error" : "success",
        duration: 7000,
        isClosable: true,
        position: "top",
      });
      await load();
    } catch (err: any) {
      toast({
        title: "Renew certificate gagal",
        description:
          err?.response?._data?.detail || err?.data?.detail || "Coba lagi nanti.",
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "top",
      });
    } finally {
      setRenewing("");
    }
  };

  const setAutoRenew = async (enabled: boolean) => {
    if (!data) return;
    setSavingAuto(true);
    setData({ ...data, auto_renew: enabled });
    try {
      await fetch("/domain-certificates/auto-renew", {
        method: "PUT",
        body: { enabled },
      });
      toast({
        title: enabled
          ? "Auto renew bulanan aktif"
          : "Auto renew bulanan dimatikan",
        status: "success",
        duration: 3000,
        isClosable: true,
        position: "top",
      });
    } catch {
      setData({ ...data, auto_renew: !enabled });
      toast({
        title: "Gagal menyimpan auto renew",
        status: "error",
        duration: 4000,
        isClosable: true,
        position: "top",
      });
    } finally {
      setSavingAuto(false);
    }
  };

  const dueCount = data?.domains.filter((item) => item.renewal_due).length || 0;

  return (
    <Modal isOpen={isShowingDomain} onClose={() => onShowingDomain(false)}>
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent
        mx={3}
        maxW="896px"
        bg="#FFFFFF"
        border="1px solid #D5DAE6"
        borderRadius="16px"
        overflow="hidden"
        boxShadow="0 20px 50px rgba(20, 24, 36, 0.18)"
        _dark={{
          bg: "#1B1F2A",
          borderColor: "#32384A",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
        }}
      >
        <Flex
          px={6}
          py={4}
          align="center"
          justify="space-between"
          gap={4}
          borderBottom="1px solid #D5DAE6"
          _dark={{ borderColor: "#32384A" }}
        >
          <HStack spacing={3}>
            <Flex
              w="36px"
              h="36px"
              borderRadius="8px"
              align="center"
              justify="center"
              bg="#EEF1FF"
              color="#4338CA"
              _dark={{ bg: "#3F447D", color: "#AEB4F4" }}
            >
              <MaterialIcon name="language" size={20} />
            </Flex>
            <Text fontFamily="heading" fontSize="18px" fontWeight="600">
              Domain
            </Text>
          </HStack>
          <Box
            as="button"
            type="button"
            aria-label="Tutup modal"
            onClick={() => onShowingDomain(false)}
            display="inline-flex"
            alignItems="center"
            justifyContent="center"
            w="36px"
            h="36px"
            borderRadius="8px"
            bg="#F3F5FA"
            border="1px solid #D5DAE6"
            color="#4A5065"
            _dark={{
              bg: "#262A35",
              borderColor: "#32384A",
              color: "#C6C5D7",
            }}
          >
            <MaterialIcon name="close" size={18} />
          </Box>
        </Flex>

        <ModalBody px={6} py={5} maxH="calc(100vh - 190px)" overflowY="auto">
          <HStack spacing={2} mb={5} flexWrap="wrap">
            <Button
              {...buttonProps}
              bg={tab === "manager" ? "#5865F2" : "#EEF1F8"}
              color={tab === "manager" ? "#FFFFFF" : "#141824"}
              _hover={{ bg: tab === "manager" ? "#4752C4" : "#E2E6F0" }}
              _dark={{
                bg: tab === "manager" ? "#5865F2" : "#262A35",
                color: tab === "manager" ? "#FFFFFF" : "#DFE2F1",
              }}
              onClick={() => setTab("manager")}
            >
              Domain Manager
            </Button>
            <Button
              {...buttonProps}
              bg={tab === "hosts" ? "#5865F2" : "#EEF1F8"}
              color={tab === "hosts" ? "#FFFFFF" : "#141824"}
              _hover={{ bg: tab === "hosts" ? "#4752C4" : "#E2E6F0" }}
              _dark={{
                bg: tab === "hosts" ? "#5865F2" : "#262A35",
                color: tab === "hosts" ? "#FFFFFF" : "#DFE2F1",
              }}
              onClick={() => setTab("hosts")}
            >
              Host Settings
            </Button>
            <Button
              {...buttonProps}
              bg={tab === "ssl" ? "#5865F2" : "#EEF1F8"}
              color={tab === "ssl" ? "#FFFFFF" : "#141824"}
              _hover={{ bg: tab === "ssl" ? "#4752C4" : "#E2E6F0" }}
              _dark={{
                bg: tab === "ssl" ? "#5865F2" : "#262A35",
                color: tab === "ssl" ? "#FFFFFF" : "#DFE2F1",
              }}
              onClick={() => setTab("ssl")}
            >
              SSL Certificates
              {dueCount > 0 ? ` (${dueCount})` : ""}
            </Button>
          </HStack>

          {tab === "manager" ? (
            <VStack align="stretch" spacing={4}>
              {managerError && (
                <Alert status="error" borderRadius="10px">
                  <AlertIcon />
                  {managerError}
                </Alert>
              )}
              {managerLoading && !manager ? (
                <Flex justify="center" py={10}>
                  <Spinner />
                </Flex>
              ) : manager ? (
                <>
                  <Alert status="info" borderRadius="10px">
                    <AlertIcon />
                    <Box>
                      <Text fontWeight="700">One place for every public domain</Text>
                      <Text fontSize="13px">
                        Apply updates Host Settings, Xray Core Configuration, and Nginx routes together.
                        Create DNS records for new domains before applying.
                      </Text>
                    </Box>
                  </Alert>

                  {manager.warnings.map((warning) => (
                    <Alert key={warning} status="warning" borderRadius="10px">
                      <AlertIcon />
                      {warning}
                    </Alert>
                  ))}

                  <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
                    <Box {...cardProps} p={4}>
                      <Text fontSize="11px" fontWeight="700" textTransform="uppercase" color="#687086">
                        Panel Domain
                      </Text>
                      <Input
                        mt={2}
                        value={panelDomain}
                        onChange={(event) => {
                          setPanelDomain(event.target.value);
                          setPreview(null);
                        }}
                        placeholder="panel.example.com"
                      />
                      <Text fontSize="12px" color="#687086" mt={2}>
                        DNS: {manager.dns_addresses[panelDomain.trim().toLowerCase()]?.join(", ") || "not checked yet"}
                      </Text>
                      {manager.panel_alias_domain && (
                        <Text fontSize="12px" color="#687086">
                          Alias: {manager.panel_alias_domain}
                        </Text>
                      )}
                    </Box>
                    <Box {...cardProps} p={4}>
                      <Text fontSize="11px" fontWeight="700" textTransform="uppercase" color="#687086">
                        SSH Domain
                      </Text>
                      <Input
                        mt={2}
                        value={sshDomain}
                        onChange={(event) => {
                          setSshDomain(event.target.value);
                          setPreview(null);
                        }}
                        placeholder="ssh.example.com"
                      />
                      <Text fontSize="12px" color="#687086" mt={2}>
                        DNS: {manager.dns_addresses[sshDomain.trim().toLowerCase()]?.join(", ") || "not checked yet"}
                      </Text>
                    </Box>
                  </SimpleGrid>

                  <Box>
                    <Text fontWeight="700" mb={1}>Xray Inbounds</Text>
                    <Text fontSize="13px" color="#687086" mb={3}>
                      Fields follow the current Core Configuration. Each inbound can use its own domain or share one.
                    </Text>
                    <VStack align="stretch" spacing={3}>
                      {manager.inbounds.map((item) => (
                        <Box key={item.tag} {...cardProps} p={4}>
                          <Flex justify="space-between" gap={3} flexWrap="wrap">
                            <Box>
                              <Text fontWeight="700">{item.tag}</Text>
                              <Text fontSize="12px" color="#687086">
                                {item.protocol.toUpperCase()} · {item.network.toUpperCase()} · {item.tls.toUpperCase()}
                                {item.path ? ` · ${item.path}` : ""}
                                {item.port ? ` · internal port ${item.port}` : ""}
                              </Text>
                            </Box>
                            <Text fontSize="12px" color="#687086">
                              {item.nginx_managed ? "Nginx route managed" : "Direct inbound"}
                            </Text>
                          </Flex>
                          <Input
                            mt={3}
                            value={inboundDomains[item.tag] || ""}
                            onChange={(event) => {
                              setInboundDomains((current) => ({
                                ...current,
                                [item.tag]: event.target.value,
                              }));
                              setPreview(null);
                            }}
                            placeholder={`${item.protocol}.example.com`}
                          />
                        </Box>
                      ))}
                      {manager.inbounds.length === 0 && (
                        <Alert status="warning" borderRadius="10px">
                          <AlertIcon />
                          No Xray inbounds were found in Core Configuration.
                        </Alert>
                      )}
                    </VStack>
                  </Box>

                  <Flex {...cardProps} p={4} justify="space-between" align="center" gap={3}>
                    <Box>
                      <Text fontWeight="700">Keep previous panel domain as alias</Text>
                      <Text fontSize="13px" color="#687086">
                        Recommended while moving the panel, so the old address keeps working.
                      </Text>
                    </Box>
                    <Switch
                      colorScheme="primary"
                      isChecked={keepPanelAlias}
                      onChange={(event) => {
                        setKeepPanelAlias(event.target.checked);
                        setPreview(null);
                      }}
                    />
                  </Flex>

                  {preview && (
                    <VStack align="stretch" spacing={2}>
                      {preview.errors.map((item) => (
                        <Alert key={item} status="error" borderRadius="10px">
                          <AlertIcon />
                          {item}
                        </Alert>
                      ))}
                      {preview.warnings.map((item) => (
                        <Alert key={item} status="warning" borderRadius="10px">
                          <AlertIcon />
                          {item}
                        </Alert>
                      ))}
                      <Box {...cardProps} p={4}>
                        <Text fontWeight="700" mb={2}>Preview Changes</Text>
                        {preview.changes.length ? (
                          preview.changes.map((change) => (
                            <Text key={change} fontSize="13px">{change}</Text>
                          ))
                        ) : (
                          <Text fontSize="13px" color="#687086">
                            No domain changes. Apply will synchronize all three places.
                          </Text>
                        )}
                      </Box>
                    </VStack>
                  )}

                  <HStack spacing={2} justify="flex-end" flexWrap="wrap">
                    <Button
                      {...buttonProps}
                      variant="outline"
                      isLoading={managerLoading}
                      onClick={loadManager}
                    >
                      Reload
                    </Button>
                    <Button
                      {...buttonProps}
                      variant="outline"
                      isLoading={previewing}
                      isDisabled={applying}
                      onClick={previewManager}
                    >
                      Preview Changes
                    </Button>
                    <Button
                      {...buttonProps}
                      bg="#5865F2"
                      color="#FFFFFF"
                      _hover={{ bg: "#4752C4" }}
                      isLoading={applying}
                      isDisabled={previewing || !manager.nginx_available}
                      onClick={applyManager}
                    >
                      Apply Domains
                    </Button>
                  </HStack>
                </>
              ) : null}
            </VStack>
          ) : tab === "hosts" ? (
            <HostsSettingsForm
              active={isShowingDomain && tab === "hosts"}
              onSaved={load}
            />
          ) : (
            <VStack align="stretch" spacing={4}>
              {error && (
                <Alert status="error" borderRadius="10px">
                  <AlertIcon />
                  {error}
                </Alert>
              )}
              {loading && !data ? (
                <Flex justify="center" py={10}>
                  <Spinner />
                </Flex>
              ) : data ? (
                <>
                  <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
                    <Box {...cardProps} p={4}>
                      <Text fontSize="11px" fontWeight="700" textTransform="uppercase" color="#687086">
                        Total domain
                      </Text>
                      <Text fontSize="22px" fontWeight="700">
                        {data.domains.length}
                      </Text>
                      <Text fontSize="12px" color="#687086">
                        {dueCount} masuk masa renew
                      </Text>
                    </Box>
                    <Box {...cardProps} p={4}>
                      <Text fontSize="11px" fontWeight="700" textTransform="uppercase" color="#687086">
                        Certificate manager
                      </Text>
                      <Text fontSize="16px" fontWeight="700">
                        {data.certificate_manager.provider}{" "}
                        {data.certificate_manager.available ? "aktif" : "tidak terhubung"}
                      </Text>
                      <Text fontSize="12px" color="#687086" noOfLines={2}>
                        {data.certificate_manager.error ||
                          "Renew diproses melalui Nginx + Certbot di host"}
                      </Text>
                    </Box>
                    <Box {...cardProps} p={4}>
                      <Flex justify="space-between" align="center" gap={3}>
                        <Box>
                          <Text fontSize="11px" fontWeight="700" textTransform="uppercase" color="#687086">
                            Auto renew
                          </Text>
                          <Text fontSize="16px" fontWeight="700">
                            Setiap bulan
                          </Text>
                        </Box>
                        <Switch
                          colorScheme="primary"
                          isChecked={data.auto_renew}
                          isDisabled={savingAuto}
                          onChange={(event) =>
                            setAutoRenew(event.target.checked)
                          }
                        />
                      </Flex>
                      <Text fontSize="12px" color="#687086">
                        Berikutnya {formatDate(data.next_auto_check_at)} UTC
                      </Text>
                    </Box>
                  </SimpleGrid>

                  <Flex
                    {...cardProps}
                    p={4}
                    justify="space-between"
                    align={{ base: "stretch", md: "center" }}
                    direction={{ base: "column", md: "row" }}
                    gap={3}
                  >
                    <Box>
                      <Text fontWeight="700">Renew certificate</Text>
                      <Text fontSize="13px" color="#687086">
                        Hanya domain dengan sisa {data.renew_before_days} hari
                        atau kurang yang di-renew. Pemeriksaan terakhir:{" "}
                        {formatDate(data.last_check_at)}.
                      </Text>
                      {data.last_result && (
                        <Text fontSize="12px" color="#687086" mt={1}>
                          Hasil terakhir: {data.last_result}
                        </Text>
                      )}
                    </Box>
                    <HStack spacing={2}>
                      <Button
                        {...buttonProps}
                        variant="outline"
                        isLoading={loading}
                        onClick={load}
                      >
                        Periksa
                      </Button>
                      <Button
                        {...buttonProps}
                        bg="#5865F2"
                        color="#FFFFFF"
                        _hover={{ bg: "#4752C4" }}
                        isLoading={renewing === "all"}
                        isDisabled={Boolean(renewing)}
                        onClick={() => renew()}
                      >
                        Renew Semua
                      </Button>
                    </HStack>
                  </Flex>

                  {data.domains.length === 0 ? (
                    <Alert status="info" borderRadius="10px">
                      <AlertIcon />
                      Belum ada domain di Host Settings.
                    </Alert>
                  ) : (
                    data.domains.map((item) => {
                      const status = statusStyle(item.certificate_status);
                      return (
                        <Box key={item.domain} {...cardProps} p={4}>
                          <Flex
                            justify="space-between"
                            align={{ base: "stretch", md: "flex-start" }}
                            direction={{ base: "column", md: "row" }}
                            gap={3}
                          >
                            <Box minW={0}>
                              <HStack spacing={2} flexWrap="wrap">
                                <Text fontWeight="700" wordBreak="break-all">
                                  {item.domain}
                                </Text>
                                <Box
                                  as="span"
                                  px={2.5}
                                  py="2px"
                                  borderRadius="full"
                                  fontSize="11px"
                                  fontWeight="700"
                                  textTransform="uppercase"
                                  bg={status.bg}
                                  color={status.color}
                                  _dark={status._dark}
                                >
                                  {status.label}
                                </Box>
                              </HStack>
                              <Text fontSize="12px" color="#687086" mt={1}>
                                {item.roles.join(", ")} ·{" "}
                                {item.sources.join(" · ")}
                              </Text>
                              <Text fontSize="13px" mt={2}>
                                {item.days_remaining === null ||
                                item.days_remaining === undefined
                                  ? "Masa berlaku tidak terbaca"
                                  : item.days_remaining < 0
                                  ? `Kedaluwarsa ${Math.abs(
                                      item.days_remaining
                                    )} hari lalu`
                                  : `Sisa ${item.days_remaining} hari`}
                                {" · "}berakhir {formatDate(item.not_after)}
                              </Text>
                              <Text fontSize="12px" color="#687086">
                                Issuer: {item.issuer || "-"} · DNS:{" "}
                                {item.dns_addresses.join(", ") || "tidak resolve"}
                              </Text>
                              {item.error && (
                                <Text fontSize="12px" color="#B91C1C" mt={1}>
                                  {item.error}
                                </Text>
                              )}
                            </Box>
                            <Button
                              {...buttonProps}
                              variant="outline"
                              flexShrink={0}
                              isLoading={renewing === item.domain}
                              isDisabled={Boolean(renewing)}
                              onClick={() => renew(item.domain)}
                            >
                              Renew
                            </Button>
                          </Flex>
                        </Box>
                      );
                    })
                  )}
                </>
              ) : null}
            </VStack>
          )}
        </ModalBody>

        <ModalFooter
          px={6}
          py={4}
          borderTop="1px solid #D5DAE6"
          _dark={{ borderColor: "#32384A" }}
        >
          <Button
            {...buttonProps}
            variant="outline"
            onClick={() => onShowingDomain(false)}
          >
            Tutup
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
