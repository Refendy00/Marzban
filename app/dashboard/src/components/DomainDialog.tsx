import { PagePanel, PagePanelBody } from "./PagePanel";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Flex,
  Grid,
  HStack,
  Input,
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

const innerCardProps = {
  bg: "#FFFFFF",
  border: "1px solid #E2E6F0",
  borderRadius: "10px",
  _dark: {
    bg: "#12151E",
    borderColor: "#282D3D",
  },
};

const inputProps = {
  h: "38px",
  fontSize: "13px",
  fontFamily: "mono",
  borderRadius: "8px",
  bg: "#FFFFFF",
  borderColor: "#D5DAE6",
  _hover: { borderColor: "#9AA3B8" },
  _focus: {
    borderColor: "#5865F2",
    boxShadow: "0 0 0 1px #5865F2",
  },
  _dark: {
    bg: "#12151E",
    borderColor: "#32384A",
    color: "#E4E7F5",
    _placeholder: { color: "#687086" },
    _hover: { borderColor: "#485069" },
    _focus: {
      borderColor: "#5865F2",
      boxShadow: "0 0 0 1px #5865F2",
    },
  },
};

const buttonProps = {
  h: "36px",
  px: 4,
  fontSize: "13px",
  fontWeight: "600",
  borderRadius: "8px",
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
  px: 3.5,
  fontSize: "13px",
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

const DnsBadge: FC<{ ips?: string[] }> = ({ ips }) => {
  const hasIps = Boolean(ips && ips.length > 0);
  return (
    <HStack
      spacing={1.5}
      px={2}
      py="2px"
      borderRadius="6px"
      fontSize="11px"
      fontWeight="600"
      fontFamily="mono"
      maxW="260px"
      bg={hasIps ? "#DCFCE7" : "#EEF1F8"}
      color={hasIps ? "#15803D" : "#687086"}
      _dark={{
        bg: hasIps ? "rgba(0, 82, 54, 0.55)" : "#232734",
        color: hasIps ? "#6FFBBE" : "#8E95A9",
      }}
    >
      <Box
        w="6px"
        h="6px"
        borderRadius="full"
        flexShrink={0}
        bg={hasIps ? "#16A34A" : "#8E95A9"}
        _dark={{ bg: hasIps ? "#4ADE80" : "#687086" }}
      />
      <Text isTruncated title={hasIps ? ips!.join(", ") : "DNS belum dicek / tidak resolve"}>
        {hasIps ? ips!.join(", ") : "DNS belum resolve"}
      </Text>
    </HStack>
  );
};

export const DomainDialog: FC = () => {
  const { isShowingDomain } = useDashboard();
  const toast = useToast();
  const [tab, setTab] = useState<"manager" | "ssl">("manager");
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
      setManagerError("Gagal memuat konfigurasi Domain Manager.");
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

  const handleRefreshAll = () => {
    loadManager();
    load();
  };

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
        title: "Pratinjau gagal",
        description:
          err?.response?._data?.detail ||
          err?.data?.detail ||
          "Periksa kembali nama domain lalu coba lagi.",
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
        title: "Domain belum dapat diterapkan",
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
      : "Tidak ada perubahan nama domain. Host Settings, Xray Core, dan Nginx akan disinkronkan ulang.";
    if (
      !window.confirm(
        `${summary}\n\nTerapkan domain ini ke Host Settings, Xray Core, dan Nginx sekarang?`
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
        title: "Domain berhasil diterapkan",
        description: result.changes.length
          ? `${result.changes.join("\n")}\nPanel: ${result.new_panel_url}`
          : `Konfigurasi disinkronkan. Panel: ${result.new_panel_url}`,
        status: "success",
        duration: 10000,
        isClosable: true,
        position: "top",
      });
      await Promise.all([loadManager(), load()]);
    } catch (err: any) {
      toast({
        title: "Gagal menerapkan domain",
        description:
          err?.response?._data?.detail ||
          err?.data?.detail ||
          "Konfigurasi sebelumnya telah dipulihkan jika memungkinkan.",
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
  const dnsMap = preview?.dns_addresses || manager?.dns_addresses || {};
  const isRefreshing = managerLoading || loading;

  return (
    <PagePanel isOpen={isShowingDomain}>
      {/* Page Header */}
      <Flex
        px={6}
        py={4}
        align="center"
        justify="space-between"
        gap={3}
        flexWrap="wrap"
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
            Domain & SSL
          </Text>
          {manager && (
            <Box
              px={2.5}
              py="2px"
              borderRadius="full"
              fontSize="11px"
              fontWeight="700"
              letterSpacing="0.04em"
              textTransform="uppercase"
              bg={manager.nginx_available ? "#DCFCE7" : "#FEE2E2"}
              color={manager.nginx_available ? "#15803D" : "#B91C1C"}
              _dark={{
                bg: manager.nginx_available ? "#005236" : "#93000A",
                color: manager.nginx_available ? "#6FFBBE" : "#FFDAD6",
              }}
            >
              {manager.nginx_available ? "Nginx Aktif" : "Nginx Offline"}
            </Box>
          )}
        </HStack>

        <HStack spacing={2.5} flexWrap="wrap">
          <HStack
            spacing={1}
            p="3px"
            borderRadius="10px"
            bg="#EEF1F8"
            border="1px solid #D5DAE6"
            _dark={{ bg: "#12151E", borderColor: "#32384A" }}
          >
            <Button
              size="sm"
              h="30px"
              px={3}
              fontSize="12.5px"
              fontWeight="600"
              borderRadius="7px"
              bg={tab === "manager" ? "#5865F2" : "transparent"}
              color={tab === "manager" ? "#FFFFFF" : "#4A5065"}
              _hover={{
                bg: tab === "manager" ? "#4752C4" : "rgba(88,101,242,0.1)",
              }}
              _dark={{
                bg: tab === "manager" ? "#5865F2" : "transparent",
                color: tab === "manager" ? "#FFFFFF" : "#A6AEC4",
                _hover: {
                  bg: tab === "manager" ? "#4752C4" : "rgba(255,255,255,0.06)",
                },
              }}
              onClick={() => setTab("manager")}
            >
              Domain Manager
            </Button>
            <Button
              size="sm"
              h="30px"
              px={3}
              fontSize="12.5px"
              fontWeight="600"
              borderRadius="7px"
              bg={tab === "ssl" ? "#5865F2" : "transparent"}
              color={tab === "ssl" ? "#FFFFFF" : "#4A5065"}
              _hover={{
                bg: tab === "ssl" ? "#4752C4" : "rgba(88,101,242,0.1)",
              }}
              _dark={{
                bg: tab === "ssl" ? "#5865F2" : "transparent",
                color: tab === "ssl" ? "#FFFFFF" : "#A6AEC4",
                _hover: {
                  bg: tab === "ssl" ? "#4752C4" : "rgba(255,255,255,0.06)",
                },
              }}
              onClick={() => setTab("ssl")}
            >
              SSL Certificates
              {dueCount > 0 && (
                <Box
                  as="span"
                  ml={1.5}
                  px={1.5}
                  py="1px"
                  borderRadius="full"
                  fontSize="10px"
                  fontWeight="700"
                  bg={tab === "ssl" ? "rgba(255,255,255,0.25)" : "#F59E0B"}
                  color="#FFFFFF"
                >
                  {dueCount}
                </Box>
              )}
            </Button>
          </HStack>

          <Button
            {...refreshBtnProps}
            leftIcon={<MaterialIcon name="refresh" size={16} />}
            isLoading={isRefreshing}
            onClick={handleRefreshAll}
          >
            Refresh
          </Button>
        </HStack>
      </Flex>

      <PagePanelBody px={6} py={5}>
        {tab === "manager" ? (
          <VStack align="stretch" spacing={4}>
            <Text fontSize="13px" color="#687086" _dark={{ color: "#9AA3B8" }}>
              Atur domain publik untuk Panel, SSH, dan setiap Inbound Xray. Menerapkan perubahan akan menyinkronkan Host Settings, Xray Core, dan rute Nginx — pastikan record DNS sudah diarahkan terlebih dahulu.
            </Text>

            {managerError && (
              <Alert status="error" borderRadius="10px">
                <AlertIcon />
                {managerError}
              </Alert>
            )}

            {managerLoading && !manager ? (
              <Flex justify="center" py={12}>
                <Spinner />
              </Flex>
            ) : manager ? (
              <>
                {manager.warnings.length > 0 && (
                  <VStack align="stretch" spacing={2}>
                    {manager.warnings.map((warning) => (
                      <Flex
                        key={warning}
                        px={4}
                        py={3}
                        borderRadius="10px"
                        align="center"
                        gap={2.5}
                        bg="#FFF7ED"
                        border="1px solid #FDBA74"
                        color="#9A3412"
                        _dark={{
                          bg: "rgba(187, 90, 0, 0.16)",
                          borderColor: "rgba(251, 146, 60, 0.35)",
                          color: "#FDBA74",
                        }}
                      >
                        <MaterialIcon name="warning" size={18} />
                        <Text fontSize="13px">{warning}</Text>
                      </Flex>
                    ))}
                  </VStack>
                )}

                {/* Main 2-column grid: Left (Panel & SSH + Alias), Right (Xray Inbounds) */}
                <Grid
                  templateColumns={{ base: "1fr", lg: "1fr 1.25fr" }}
                  gap={4}
                  alignItems="start"
                >
                  {/* Left Column */}
                  <VStack align="stretch" spacing={4}>
                    <Box {...cardProps} p={5}>
                      <HStack justify="space-between" mb={4}>
                        <HStack spacing={2}>
                          <MaterialIcon name="dns" size={18} />
                          <Text fontSize="14px" fontWeight="700">
                            Domain Utama
                          </Text>
                        </HStack>
                        <Text fontSize="12px" color="#687086" _dark={{ color: "#8E95A9" }}>
                          Panel & SSH
                        </Text>
                      </HStack>

                      <VStack align="stretch" spacing={4}>
                        {/* Panel Domain */}
                        <Box>
                          <Flex justify="space-between" align="center" mb={1.5} gap={2} flexWrap="wrap">
                            <Text
                              fontSize="11px"
                              fontWeight="700"
                              letterSpacing="0.04em"
                              textTransform="uppercase"
                              color="#687086"
                              _dark={{ color: "#9AA3B8" }}
                            >
                              Panel Domain
                            </Text>
                            <DnsBadge ips={dnsMap[panelDomain.trim().toLowerCase()]} />
                          </Flex>
                          <Input
                            {...inputProps}
                            value={panelDomain}
                            onChange={(event) => {
                              setPanelDomain(event.target.value);
                              setPreview(null);
                            }}
                            placeholder="panel.domainkamu.com"
                          />
                          {manager.panel_alias_domain && (
                            <HStack spacing={1.5} mt={2}>
                              <Text fontSize="11.5px" color="#687086" _dark={{ color: "#8E95A9" }}>
                                Alias aktif:
                              </Text>
                              <Text
                                fontSize="11.5px"
                                fontFamily="mono"
                                fontWeight="600"
                                color="#4338CA"
                                _dark={{ color: "#AEB4F4" }}
                              >
                                {manager.panel_alias_domain}
                              </Text>
                            </HStack>
                          )}
                        </Box>

                        {/* SSH Domain */}
                        <Box>
                          <Flex justify="space-between" align="center" mb={1.5} gap={2} flexWrap="wrap">
                            <Text
                              fontSize="11px"
                              fontWeight="700"
                              letterSpacing="0.04em"
                              textTransform="uppercase"
                              color="#687086"
                              _dark={{ color: "#9AA3B8" }}
                            >
                              SSH Domain
                            </Text>
                            <DnsBadge ips={dnsMap[sshDomain.trim().toLowerCase()]} />
                          </Flex>
                          <Input
                            {...inputProps}
                            value={sshDomain}
                            onChange={(event) => {
                              setSshDomain(event.target.value);
                              setPreview(null);
                            }}
                            placeholder="ssh.domainkamu.com"
                          />
                        </Box>
                      </VStack>
                    </Box>

                    {/* Keep Panel Alias Toggle */}
                    <Flex
                      {...cardProps}
                      p={4}
                      justify="space-between"
                      align="center"
                      gap={4}
                    >
                      <Box>
                        <Text fontSize="13.5px" fontWeight="700">
                          Pertahankan domain panel lama sebagai alias
                        </Text>
                        <Text
                          fontSize="12.5px"
                          color="#687086"
                          _dark={{ color: "#8E95A9" }}
                          mt={0.5}
                        >
                          Disarankan saat ganti domain panel agar alamat lama tetap bisa dibuka.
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
                  </VStack>

                  {/* Right Column: Xray Inbounds */}
                  <Box {...cardProps} p={5}>
                    <Flex justify="space-between" align="center" mb={1} gap={2} flexWrap="wrap">
                      <HStack spacing={2}>
                        <MaterialIcon name="hub" size={18} />
                        <Text fontSize="14px" fontWeight="700">
                          Domain Inbound Xray
                        </Text>
                      </HStack>
                      <Box
                        px={2}
                        py="2px"
                        borderRadius="6px"
                        fontSize="11px"
                        fontWeight="700"
                        bg="#EEF1FF"
                        color="#4338CA"
                        _dark={{ bg: "#2B3052", color: "#AEB4F4" }}
                      >
                        {manager.inbounds.length} inbound
                      </Box>
                    </Flex>
                    <Text
                      fontSize="12.5px"
                      color="#687086"
                      _dark={{ color: "#8E95A9" }}
                      mb={3.5}
                    >
                      Mengikuti Xray Core Configuration saat ini. Setiap inbound dapat memakai domain masing-masing.
                    </Text>

                    <VStack align="stretch" spacing={2.5}>
                      {manager.inbounds.map((item) => {
                        const currentVal = inboundDomains[item.tag] || "";
                        const ips = dnsMap[currentVal.trim().toLowerCase()];
                        return (
                          <Box key={item.tag} {...innerCardProps} p={3.5}>
                            <Flex
                              justify="space-between"
                              align="center"
                              gap={2}
                              mb={2}
                              flexWrap="wrap"
                            >
                              <HStack spacing={2} flexWrap="wrap">
                                <Text fontSize="13.5px" fontWeight="700">
                                  {item.tag}
                                </Text>
                                <Box
                                  px={2}
                                  py="1px"
                                  borderRadius="5px"
                                  fontSize="10.5px"
                                  fontWeight="700"
                                  textTransform="uppercase"
                                  bg="#EEF1F8"
                                  color="#4A5065"
                                  _dark={{ bg: "#262A35", color: "#C6C5D7" }}
                                >
                                  {item.protocol}
                                </Box>
                                <Text
                                  fontSize="11.5px"
                                  fontFamily="mono"
                                  color="#687086"
                                  _dark={{ color: "#8E95A9" }}
                                >
                                  {item.network} · {item.tls}
                                  {item.path ? ` · ${item.path}` : ""}
                                  {item.port ? ` · :${item.port}` : ""}
                                </Text>
                              </HStack>

                              <Box
                                px={2}
                                py="1px"
                                borderRadius="5px"
                                fontSize="10.5px"
                                fontWeight="600"
                                bg={item.nginx_managed ? "#EEF1FF" : "#EEF1F8"}
                                color={item.nginx_managed ? "#4338CA" : "#687086"}
                                _dark={{
                                  bg: item.nginx_managed ? "rgba(88,101,242,0.18)" : "#232734",
                                  color: item.nginx_managed ? "#AEB4F4" : "#8E95A9",
                                }}
                              >
                                {item.nginx_managed ? "Nginx Route" : "Direct"}
                              </Box>
                            </Flex>

                            <Flex
                              gap={2.5}
                              align={{ base: "stretch", sm: "center" }}
                              direction={{ base: "column", sm: "row" }}
                            >
                              <Input
                                {...inputProps}
                                h="35px"
                                flex="1"
                                value={currentVal}
                                onChange={(event) => {
                                  setInboundDomains((current) => ({
                                    ...current,
                                    [item.tag]: event.target.value,
                                  }));
                                  setPreview(null);
                                }}
                                placeholder={`${item.protocol}.domainkamu.com`}
                              />
                              <Box flexShrink={0}>
                                <DnsBadge ips={ips} />
                              </Box>
                            </Flex>
                          </Box>
                        );
                      })}

                      {manager.inbounds.length === 0 && (
                        <Box
                          px={4}
                          py={3}
                          borderRadius="10px"
                          bg="#FFF7ED"
                          border="1px solid #FDBA74"
                          color="#9A3412"
                          _dark={{
                            bg: "rgba(187, 90, 0, 0.16)",
                            borderColor: "rgba(251, 146, 60, 0.35)",
                            color: "#FDBA74",
                          }}
                        >
                          <Text fontSize="13px">
                            Belum ada inbound Xray ditemukan di Core Configuration.
                          </Text>
                        </Box>
                      )}
                    </VStack>
                  </Box>
                </Grid>

                {/* Preview Output */}
                {preview && (
                  <Box {...cardProps} p={4}>
                    <HStack justify="space-between" mb={2.5}>
                      <HStack spacing={2}>
                        <MaterialIcon name="preview" size={18} />
                        <Text fontSize="14px" fontWeight="700">
                          Pratinjau Perubahan
                        </Text>
                      </HStack>
                      <Box
                        px={2}
                        py="2px"
                        borderRadius="full"
                        fontSize="11px"
                        fontWeight="700"
                        bg={preview.can_apply ? "#DCFCE7" : "#FEE2E2"}
                        color={preview.can_apply ? "#15803D" : "#B91C1C"}
                        _dark={{
                          bg: preview.can_apply ? "#005236" : "#93000A",
                          color: preview.can_apply ? "#6FFBBE" : "#FFDAD6",
                        }}
                      >
                        {preview.can_apply ? "Siap diterapkan" : "Perlu perbaikan"}
                      </Box>
                    </HStack>

                    <VStack align="stretch" spacing={2}>
                      {preview.errors.map((item) => (
                        <Flex
                          key={item}
                          px={3.5}
                          py={2.5}
                          borderRadius="8px"
                          align="center"
                          gap={2}
                          bg="#FEE2E2"
                          color="#991B1B"
                          _dark={{ bg: "rgba(147, 0, 10, 0.35)", color: "#FFDAD6" }}
                        >
                          <MaterialIcon name="error" size={16} />
                          <Text fontSize="12.5px">{item}</Text>
                        </Flex>
                      ))}
                      {preview.warnings.map((item) => (
                        <Flex
                          key={item}
                          px={3.5}
                          py={2.5}
                          borderRadius="8px"
                          align="center"
                          gap={2}
                          bg="#FFF7ED"
                          color="#9A3412"
                          _dark={{ bg: "rgba(187, 90, 0, 0.22)", color: "#FDBA74" }}
                        >
                          <MaterialIcon name="warning" size={16} />
                          <Text fontSize="12.5px">{item}</Text>
                        </Flex>
                      ))}
                      {preview.changes.length > 0 ? (
                        <VStack
                          align="stretch"
                          spacing={1}
                          p={3}
                          borderRadius="8px"
                          bg="#FFFFFF"
                          border="1px solid #E2E6F0"
                          _dark={{ bg: "#12151E", borderColor: "#282D3D" }}
                        >
                          {preview.changes.map((change) => (
                            <Text key={change} fontSize="12.5px" fontFamily="mono">
                              • {change}
                            </Text>
                          ))}
                        </VStack>
                      ) : (
                        <Text fontSize="13px" color="#687086" _dark={{ color: "#8E95A9" }}>
                          Tidak ada perubahan domain. Menekan Terapkan akan menyinkronkan ulang Host Settings, Xray Core, dan Nginx.
                        </Text>
                      )}
                    </VStack>
                  </Box>
                )}

                {/* Bottom Action Bar */}
                <Flex
                  {...cardProps}
                  px={5}
                  py={3.5}
                  justify="space-between"
                  align={{ base: "stretch", md: "center" }}
                  direction={{ base: "column", md: "row" }}
                  gap={3}
                >
                  <Box>
                    <Text fontSize="12.5px" color="#687086" _dark={{ color: "#8E95A9" }}>
                      {manager.updated_at
                        ? `Terakhir diperbarui: ${formatDate(manager.updated_at)}`
                        : "Klik Pratinjau untuk cek DNS dan daftar perubahan sebelum menerapkan."}
                    </Text>
                    {manager.last_result && (
                      <Text
                        fontSize="12px"
                        color="#687086"
                        _dark={{ color: "#7D859B" }}
                        mt={0.5}
                      >
                        Status terakhir: {manager.last_result}
                      </Text>
                    )}
                  </Box>

                  <HStack spacing={2.5} justify="flex-end" flexWrap="wrap">
                    <Button
                      {...secondaryBtnProps}
                      isLoading={previewing}
                      isDisabled={applying}
                      onClick={previewManager}
                    >
                      Pratinjau
                    </Button>
                    <Button
                      {...buttonProps}
                      bg="#5865F2"
                      color="#FFFFFF"
                      _hover={{ bg: "#4752C4" }}
                      _active={{ bg: "#3C45A5" }}
                      isLoading={applying}
                      isDisabled={previewing || !manager.nginx_available}
                      onClick={applyManager}
                    >
                      Terapkan Domain
                    </Button>
                  </HStack>
                </Flex>
              </>
            ) : null}
          </VStack>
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
                      {...secondaryBtnProps}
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
                            {...secondaryBtnProps}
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
      </PagePanelBody>
    </PagePanel>
  );
};
