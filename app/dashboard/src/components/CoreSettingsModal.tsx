import {
  Badge,
  Box,
  Button,
  chakra,
  Checkbox,
  CircularProgress,
  HStack,
  IconButton,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Select,
  SimpleGrid,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text,
  Tooltip,
  useToast,
  VStack,
} from "@chakra-ui/react";
import {
  ArrowPathIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  Cog6ToothIcon,
} from "@heroicons/react/24/outline";
import classNames from "classnames";
import { useCoreSettings } from "contexts/CoreSettingsContext";
import { useDashboard } from "contexts/DashboardContext";
import { FC, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetch } from "service/http";
import { Icon } from "./Icon";
import { JsonEditor } from "./JsonEditor";
import "./JsonEditor/themes.js";

const UsageIcon = chakra(Cog6ToothIcon, {
  baseStyle: { w: 5, h: 5 },
});
export const ReloadIcon = chakra(ArrowPathIcon, {
  baseStyle: { w: 4, h: 4 },
});
export const FullScreenIcon = chakra(ArrowsPointingOutIcon, {
  baseStyle: { w: 4, h: 4 },
});
export const ExitFullScreenIcon = chakra(ArrowsPointingInIcon, {
  baseStyle: { w: 3, h: 3 },
});

type OverviewData = {
  system?: any;
  ssh?: any;
  xray?: any;
  domain?: any;
};

type Backup = {
  name: string;
  created_at: string;
  size: number;
};

type LogSource = "all" | "xray" | "ssh" | "panel" | "nginx";
type LogData = Record<Exclude<LogSource, "all">, { lines: string[]; error?: string | null }>;

const emptyLogs: LogData = {
  xray: { lines: [] },
  ssh: { lines: [] },
  panel: { lines: [] },
  nginx: { lines: [] },
};

const formatUptime = (seconds?: number) => {
  if (!seconds) return "-";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

const errorMessage = (error: any, fallback: string) => {
  const detail = error?.response?._data?.detail || error?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object") {
    return String(detail[Object.keys(detail)[0]] || fallback);
  }
  return error?.message || fallback;
};

const StatusCard: FC<{
  label: string;
  online?: boolean;
  value: string;
  detail: string;
}> = ({ label, online, value, detail }) => (
  <Box
    border="1px solid"
    borderColor="gray.200"
    _dark={{ borderColor: "gray.700", bg: "gray.800" }}
    borderRadius="lg"
    p={4}
  >
    <HStack justifyContent="space-between">
      <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" opacity={0.65}>
        {label}
      </Text>
      <Badge colorScheme={online ? "green" : "red"}>{online ? "Online" : "Offline"}</Badge>
    </HStack>
    <Text fontSize="xl" fontWeight="bold" mt={2}>
      {value}
    </Text>
    <Text fontSize="sm" opacity={0.72} whiteSpace="pre-line">
      {detail}
    </Text>
  </Box>
);

const CoreSettingModalContent: FC<{ onClose: () => void }> = ({ onClose }) => {
  const toast = useToast();
  const { t } = useTranslation();
  const { isEditingCore } = useDashboard();
  const {
    fetchCoreSettings,
    updateConfig,
    isLoading,
    isPostLoading,
    config,
    version,
    restartCore,
  } = useCoreSettings();

  const [tabIndex, setTabIndex] = useState(0);
  const [overview, setOverview] = useState<OverviewData>({});
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [editorValue, setEditorValue] = useState<any>(null);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [selectedBackup, setSelectedBackup] = useState("");
  const [validating, setValidating] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);

  const [logs, setLogs] = useState<LogData>(emptyLogs);
  const [logSource, setLogSource] = useState<LogSource>("xray");
  const [logSearch, setLogSearch] = useState("");
  const [logsPaused, setLogsPaused] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [clearedMarkers, setClearedMarkers] = useState<Record<string, string>>({});
  const [logsUpdatedAt, setLogsUpdatedAt] = useState<Date | null>(null);
  const logsDiv = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [isFullScreen, setFullScreen] = useState(false);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    const [system, ssh, xray, domain] = await Promise.allSettled([
      fetch("/system"),
      fetch("/ssh-server"),
      fetch("/xray-server"),
      fetch("/domain-manager"),
    ]);
    setOverview({
      system: system.status === "fulfilled" ? system.value : undefined,
      ssh: ssh.status === "fulfilled" ? ssh.value : undefined,
      xray: xray.status === "fulfilled" ? xray.value : undefined,
      domain: domain.status === "fulfilled" ? domain.value : undefined,
    });
    setOverviewLoading(false);
  }, []);

  const loadBackups = useCallback(async () => {
    try {
      const result = await fetch("/core/config/backups");
      setBackups(result.backups || []);
      setSelectedBackup((current) => current || result.backups?.[0]?.name || "");
    } catch {
      setBackups([]);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      const result = await fetch("/core/logs/recent");
      setLogs({
        xray: result.xray || { lines: [] },
        ssh: result.ssh || { lines: [] },
        panel: result.panel || { lines: [] },
        nginx: result.nginx || { lines: [] },
      });
      setLogsUpdatedAt(new Date());
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Failed to load logs"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    }
  }, [toast]);

  useEffect(() => {
    if (!isEditingCore) return;
    fetchCoreSettings();
    loadOverview();
    loadBackups();
  }, [isEditingCore, fetchCoreSettings, loadOverview, loadBackups]);

  useEffect(() => {
    if (config) {
      setEditorValue(config);
      setValidation(null);
    }
  }, [config]);

  useEffect(() => {
    if (!isEditingCore || tabIndex !== 2 || logsPaused) return;
    loadLogs();
    const timer = window.setInterval(loadLogs, 3000);
    return () => window.clearInterval(timer);
  }, [isEditingCore, tabIndex, logsPaused, loadLogs]);

  const parsedEditor = useMemo(() => {
    if (editorValue === null || editorValue === undefined) return null;
    if (typeof editorValue !== "string") return editorValue;
    try {
      return JSON.parse(editorValue);
    } catch {
      return null;
    }
  }, [editorValue]);

  const isDirty = useMemo(() => {
    if (!config || editorValue === null) return false;
    if (typeof editorValue === "string") {
      try {
        return JSON.stringify(JSON.parse(editorValue)) !== JSON.stringify(config);
      } catch {
        return true;
      }
    }
    return JSON.stringify(editorValue) !== JSON.stringify(config);
  }, [config, editorValue]);

  const visibleLogs = useMemo(() => {
    const sources: Exclude<LogSource, "all">[] =
      logSource === "all" ? ["xray", "ssh", "panel", "nginx"] : [logSource];
    const query = logSearch.trim().toLowerCase();
    return sources.flatMap((source) => {
      const marker = clearedMarkers[source];
      const markerIndex = marker ? logs[source].lines.lastIndexOf(marker) : -1;
      const lines = markerIndex >= 0 ? logs[source].lines.slice(markerIndex + 1) : logs[source].lines;
      const labelled = lines.map((line) => `[${source}] ${line}`);
      if (logs[source].error) labelled.push(`[${source}] ${logs[source].error}`);
      return query
        ? labelled.filter((line) => line.toLowerCase().includes(query))
        : labelled;
    });
  }, [logs, logSource, logSearch, clearedMarkers]);

  useEffect(() => {
    if (autoScroll && logsDiv.current) {
      logsDiv.current.scrollTop = logsDiv.current.scrollHeight;
    }
  }, [visibleLogs, autoScroll]);

  const close = () => {
    if (isDirty && !window.confirm("Discard unsaved Xray configuration changes?")) {
      return;
    }
    onClose();
  };

  const validate = async () => {
    if (!parsedEditor) {
      setValidation("Invalid JSON");
      return;
    }
    setValidating(true);
    try {
      const result = await fetch("/core/config/validate", {
        method: "POST",
        body: parsedEditor,
      });
      setValidation(
        `Valid · ${result.inbound_count} inbounds · ${result.outbound_count} outbounds · ${result.routing_rule_count} routing rules`
      );
    } catch (error: any) {
      setValidation(errorMessage(error, "Configuration is invalid"));
    } finally {
      setValidating(false);
    }
  };

  const save = async () => {
    if (!parsedEditor) {
      toast({
        title: "Invalid JSON",
        status: "error",
        isClosable: true,
        position: "top",
      });
      return;
    }
    try {
      await updateConfig(parsedEditor as any);
      toast({
        title: t("core.successMessage"),
        status: "success",
        isClosable: true,
        position: "top",
      });
      fetchCoreSettings();
      loadBackups();
      loadOverview();
    } catch (error: any) {
      toast({
        title: errorMessage(error, t("core.generalErrorMessage")),
        status: "error",
        isClosable: true,
        position: "top",
      });
    }
  };

  const rollback = async () => {
    if (!selectedBackup) return;
    if (
      !window.confirm(
        `Rollback Xray configuration to ${selectedBackup}? Current configuration will be backed up first.`
      )
    ) {
      return;
    }
    setRollingBack(true);
    try {
      await fetch("/core/config/rollback", {
        method: "POST",
        body: { name: selectedBackup },
      });
      toast({
        title: "Xray configuration rolled back",
        status: "success",
        isClosable: true,
        position: "top",
      });
      fetchCoreSettings();
      loadBackups();
      loadOverview();
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Rollback failed"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setRollingBack(false);
    }
  };

  const restart = async () => {
    if (!window.confirm("Restart Xray core now? Active Xray connections will drop briefly.")) {
      return;
    }
    setRestarting(true);
    try {
      await restartCore();
      toast({
        title: "Xray core restarted",
        status: "success",
        isClosable: true,
        position: "top",
      });
      loadOverview();
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Failed to restart Xray core"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setRestarting(false);
    }
  };

  const downloadLogs = () => {
    const blob = new Blob([visibleLogs.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bvpn-${logSource}-logs.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const clearLogs = () => {
    setClearedMarkers({
      xray: logs.xray.lines[logs.xray.lines.length - 1] || "",
      ssh: logs.ssh.lines[logs.ssh.lines.length - 1] || "",
      panel: logs.panel.lines[logs.panel.lines.length - 1] || "",
      nginx: logs.nginx.lines[logs.nginx.lines.length - 1] || "",
    });
  };

  const toggleFullScreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
      setFullScreen(false);
    } else {
      editorRef.current?.requestFullscreen();
      setFullScreen(true);
    }
  };

  const xrayInbounds = overview.xray?.inbounds || [];
  const reachableInbounds = xrayInbounds.filter((item: any) => item.reachable).length;

  return (
    <>
      <ModalBody>
        <Tabs index={tabIndex} onChange={setTabIndex} colorScheme="primary">
          <TabList overflowX="auto">
            <Tab>Overview</Tab>
            <Tab>Xray</Tab>
            <Tab>Logs</Tab>
          </TabList>
          <TabPanels>
            <TabPanel px={0}>
              {overviewLoading && <CircularProgress isIndeterminate size="18px" mb={3} />}
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
                <StatusCard
                  label="Xray Core"
                  online={!!overview.xray?.online}
                  value={overview.xray?.online ? "Online" : "Offline"}
                  detail={`Version ${overview.xray?.version || version || "-"}\n${reachableInbounds}/${xrayInbounds.length} inbounds reachable`}
                />
                <StatusCard
                  label="SSH Service"
                  online={!!overview.ssh?.online}
                  value={overview.ssh?.online ? "Online" : "Offline"}
                  detail={`Uptime ${formatUptime(overview.ssh?.uptime_seconds)}\n${overview.ssh?.sessions?.total || 0} active sessions`}
                />
                <StatusCard
                  label="Panel"
                  online={!!overview.system}
                  value={overview.system ? "Online" : "Offline"}
                  detail={`Version ${overview.system?.version || "-"}\n${overview.system?.total_user || 0} users`}
                />
                <StatusCard
                  label="Nginx"
                  online={!!overview.domain?.nginx_available}
                  value={overview.domain?.nginx_available ? "Online" : "Unavailable"}
                  detail={"Ports 80 / 443\nNginx + Certbot"}
                />
              </SimpleGrid>
            </TabPanel>

            <TabPanel px={0}>
              <HStack justifyContent="space-between" mb={3}>
                <Text fontWeight="semibold">
                  {t("core.configuration")} {isDirty && <Badge colorScheme="orange">Unsaved</Badge>}
                </Text>
                {version && <Badge textTransform="lowercase">v{version}</Badge>}
              </HStack>
              <Box position="relative" ref={editorRef} height="460px">
                <JsonEditor
                  json={config}
                  onChange={(value) => {
                    setEditorValue(value);
                    setValidation(null);
                  }}
                />
                <IconButton
                  size="xs"
                  aria-label="full screen"
                  variant="ghost"
                  position="absolute"
                  top="2"
                  right="4"
                  onClick={toggleFullScreen}
                >
                  {!isFullScreen ? <FullScreenIcon /> : <ExitFullScreenIcon />}
                </IconButton>
              </Box>
              {validation && (
                <Text
                  mt={3}
                  fontSize="sm"
                  color={validation.startsWith("Valid") ? "green.500" : "red.500"}
                >
                  {validation}
                </Text>
              )}
              <HStack mt={4} alignItems="flex-end" flexWrap="wrap">
                <Box flex="1" minW="240px">
                  <Text fontSize="sm" fontWeight="semibold" mb={1}>
                    Configuration backup
                  </Text>
                  <Select
                    size="sm"
                    value={selectedBackup}
                    onChange={(event) => setSelectedBackup(event.target.value)}
                    placeholder={backups.length ? undefined : "No backups yet"}
                  >
                    {backups.map((backup) => (
                      <option key={backup.name} value={backup.name}>
                        {backup.name} · {new Date(backup.created_at).toLocaleString()}
                      </option>
                    ))}
                  </Select>
                </Box>
                <Button
                  size="sm"
                  onClick={rollback}
                  isDisabled={!selectedBackup}
                  isLoading={rollingBack}
                >
                  Rollback
                </Button>
              </HStack>
            </TabPanel>

            <TabPanel px={0}>
              <VStack align="stretch" spacing={3}>
                <HStack flexWrap="wrap">
                  <Select
                    size="sm"
                    width="140px"
                    value={logSource}
                    onChange={(event) => setLogSource(event.target.value as LogSource)}
                  >
                    <option value="all">All</option>
                    <option value="xray">Xray</option>
                    <option value="ssh">SSH</option>
                    <option value="panel">Panel</option>
                    <option value="nginx">Nginx</option>
                  </Select>
                  <Input
                    size="sm"
                    flex="1"
                    minW="180px"
                    placeholder="Search logs"
                    value={logSearch}
                    onChange={(event) => setLogSearch(event.target.value)}
                  />
                  <Button size="sm" onClick={() => setLogsPaused((value) => !value)}>
                    {logsPaused ? "Resume" : "Pause"}
                  </Button>
                  <Button size="sm" onClick={clearLogs}>
                    Clear
                  </Button>
                  <Button size="sm" onClick={downloadLogs} isDisabled={!visibleLogs.length}>
                    Download
                  </Button>
                </HStack>
                <HStack justifyContent="space-between" flexWrap="wrap">
                  <Checkbox
                    size="sm"
                    isChecked={autoScroll}
                    onChange={(event) => setAutoScroll(event.target.checked)}
                  >
                    Auto-scroll
                  </Checkbox>
                  <Text fontSize="xs" opacity={0.65}>
                    {visibleLogs.length} lines
                    {logsUpdatedAt ? ` · updated ${logsUpdatedAt.toLocaleTimeString()}` : ""}
                    {logsPaused ? " · paused" : ""}
                  </Text>
                </HStack>
                <Box
                  border="1px solid"
                  borderColor="gray.300"
                  bg="#F9F9F9"
                  _dark={{ borderColor: "gray.500", bg: "#2e3440" }}
                  borderRadius={5}
                  height="420px"
                  p={3}
                  overflowY="auto"
                  ref={logsDiv}
                >
                  {visibleLogs.length ? (
                    visibleLogs.map((message, index) => (
                      <Text
                        fontSize="xs"
                        fontFamily="mono"
                        opacity={0.85}
                        key={`${index}-${message}`}
                        whiteSpace="pre-wrap"
                        wordBreak="break-word"
                      >
                        {message}
                      </Text>
                    ))
                  ) : (
                    <Text fontSize="sm" opacity={0.65}>
                      No log lines.
                    </Text>
                  )}
                </Box>
              </VStack>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </ModalBody>
      <ModalFooter>
        <HStack w="full" justifyContent="space-between" flexWrap="wrap">
          <Button
            size="sm"
            leftIcon={
              <ReloadIcon className={classNames({ "animate-spin": restarting })} />
            }
            onClick={restart}
            isLoading={restarting}
          >
            {t("core.restartCore")}
          </Button>
          <HStack>
            <Button size="sm" variant="ghost" onClick={close}>
              Close
            </Button>
            {tabIndex === 1 && (
              <>
                <Button size="sm" onClick={validate} isLoading={validating}>
                  Validate
                </Button>
                <Button
                  size="sm"
                  colorScheme="primary"
                  px="5"
                  onClick={save}
                  isDisabled={isLoading || isPostLoading || !isDirty}
                  isLoading={isPostLoading}
                >
                  {t("core.save")}
                </Button>
              </>
            )}
          </HStack>
        </HStack>
      </ModalFooter>
    </>
  );
};

export const CoreSettingsModal: FC = () => {
  const { isEditingCore } = useDashboard();
  const onClose = useDashboard.setState.bind(null, { isEditingCore: false });
  const { t } = useTranslation();

  return (
    <Modal isOpen={isEditingCore} onClose={onClose} size="4xl">
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3" w="full">
        <ModalHeader pt={6}>
          <HStack gap={2}>
            <Icon color="primary">
              <UsageIcon color="white" />
            </Icon>
            <Text fontWeight="semibold" fontSize="lg">
              {t("core.title")}
            </Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton mt={3} />
        <CoreSettingModalContent onClose={onClose} />
      </ModalContent>
    </Modal>
  );
};
