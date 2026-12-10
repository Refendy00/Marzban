import { PagePanel, PagePanelBody } from "./PagePanel";
import {
  Box,
  Button,
  CircularProgress,
  Flex,
  HStack,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
  useColorMode,
} from "@chakra-ui/react";
import { ApexOptions } from "apexcharts";
import { useDashboard } from "contexts/DashboardContext";
import { FC, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import ReactApexChart from "react-apexcharts";
import { useTranslation } from "react-i18next";
import { fetch } from "service/http";
import { formatBytes } from "utils/formatByte";
import { MaterialIcon } from "./MaterialIcon";

type MonitorData = {
  hostname: string;
  os: string;
  kernel: string;
  arch: string;
  uptime_seconds: number;
  public_ip: string;
  isp: string;
  location: string;
  cpu: {
    percent: number;
    cores: number;
    model: string;
    load_1: number;
    load_5: number;
    load_15: number;
  };
  memory: {
    total: number;
    used: number;
    available: number;
    percent: number;
    swap_total: number;
    swap_used: number;
    swap_percent: number;
  };
  disk: {
    total: number;
    used: number;
    free: number;
    percent: number;
    mount: string;
  };
  network: {
    interface: string;
    rx_bytes_per_sec: number;
    tx_bytes_per_sec: number;
    rx_total: number;
    tx_total: number;
  };
};

type SpeedSample = {
  label: string;
  rx: number;
  tx: number;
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

const safeFormatBytes = (val: number) => {
  if (!Number.isFinite(val) || val < 1) return "0 B";
  return String(formatBytes(val));
};

const formatSpeed = (bytesPerSec: number) => `${safeFormatBytes(bytesPerSec)}/s`;

const formatUptime = (seconds: number, isEn: boolean) => {
  if (!seconds || seconds < 60) return isEn ? "< 1 min" : "< 1 menit";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) {
    return isEn ? `${days}d ${hours}h ${mins}m` : `${days} hari ${hours} jam`;
  }
  if (hours > 0) {
    return isEn ? `${hours}h ${mins}m` : `${hours} jam ${mins} mnt`;
  }
  return isEn ? `${mins} min` : `${mins} menit`;
};

const barTone = (pct: number) => {
  if (pct >= 85) return { light: "#DC2626", dark: "#F87171", badgeBg: "#FEE2E2", badgeColor: "#B91C1C", badgeBgDark: "#93000A", badgeColorDark: "#FFDAD6" };
  if (pct >= 65) return { light: "#D97706", dark: "#FBBF24", badgeBg: "#FFEDD5", badgeColor: "#C2410C", badgeBgDark: "rgba(187,90,0,0.4)", badgeColorDark: "#FDBA74" };
  return { light: "#5865F2", dark: "#7C87FF", badgeBg: "#DCFCE7", badgeColor: "#15803D", badgeBgDark: "#005236", badgeColorDark: "#6FFBBE" };
};

export const MonitorDialog: FC = () => {
  const { isShowingMonitor } = useDashboard();
  const { i18n } = useTranslation();
  const isEn = (i18n.language || "id").toLowerCase().startsWith("en");
  const L = (idText: string, enText: string) => (isEn ? enText : idText);
  const { colorMode } = useColorMode();
  const isDark = colorMode === "dark";

  const [data, setData] = useState<MonitorData | null>(null);
  const [samples, setSamples] = useState<SpeedSample[]>([]);
  const [loading, setLoading] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch<MonitorData>("/system/monitor");
      setData(res);
      setError("");
      const timeLabel = new Date().toLocaleTimeString(isEn ? "en-US" : "id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      setSamples((prev) => {
        const next = [
          ...prev,
          {
            label: timeLabel,
            rx: res.network.rx_bytes_per_sec || 0,
            tx: res.network.tx_bytes_per_sec || 0,
          },
        ];
        return next.slice(-28);
      });
    } catch {
      setError(
        isEn
          ? "Failed to load VPS monitor data."
          : "Gagal mengambil data monitor VPS."
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    if (!isShowingMonitor) return;
    load(false);
    if (paused) return;
    const timer = window.setInterval(() => load(true), 3000);
    return () => window.clearInterval(timer);
  }, [isShowingMonitor, paused, load]);

  const chartSeries = useMemo(
    () => [
      { name: "Download (RX)", data: samples.map((s) => s.rx) },
      { name: "Upload (TX)", data: samples.map((s) => s.tx) },
    ],
    [samples]
  );

  const chartOptions: ApexOptions = useMemo(
    () => ({
      chart: {
        type: "area",
        toolbar: { show: false },
        zoom: { enabled: false },
        animations: { enabled: false },
        background: "transparent",
        fontFamily: "inherit",
      },
      theme: { mode: isDark ? "dark" : "light" },
      colors: ["#5865F2", "#10B981"],
      stroke: { curve: "straight", width: 2.2 },
      fill: {
        type: "gradient",
        gradient: {
          shadeIntensity: 1,
          opacityFrom: isDark ? 0.3 : 0.22,
          opacityTo: 0.02,
          stops: [0, 95, 100],
        },
      },
      dataLabels: { enabled: false },
      markers: { size: 0, hover: { size: 5 } },
      grid: {
        borderColor: isDark ? "#282D3D" : "#E2E6F0",
        strokeDashArray: 4,
        padding: { left: 8, right: 12 },
      },
      xaxis: {
        type: "category",
        categories: samples.map((s) => s.label),
        axisBorder: { show: false },
        axisTicks: { show: false },
        labels: {
          style: {
            colors: isDark ? "#8E95A9" : "#687086",
            fontSize: "10.5px",
          },
          rotate: 0,
          hideOverlappingLabels: true,
        },
      },
      yaxis: {
        min: 0,
        forceNiceScale: true,
        labels: {
          style: {
            colors: isDark ? "#8E95A9" : "#687086",
            fontSize: "11px",
          },
          formatter: (val: number) => formatSpeed(val),
        },
      },
      tooltip: {
        theme: isDark ? "dark" : "light",
        y: {
          formatter: (val: number) => formatSpeed(val),
        },
      },
      legend: {
        position: "top",
        horizontalAlign: "right",
        fontSize: "12px",
        labels: { colors: isDark ? "#C6C5D7" : "#4A5065" },
      },
    }),
    [isDark, samples]
  );

  const cpuTone = barTone(data?.cpu.percent || 0);
  const ramTone = barTone(data?.memory.percent || 0);
  const diskTone = barTone(data?.disk.percent || 0);

  return (
    <PagePanel isOpen={isShowingMonitor}>
      {/* Header */}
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
            <MaterialIcon name="monitoring" size={20} />
          </Flex>
          <Text fontFamily="heading" fontSize="18px" fontWeight="600">
            Monitor
          </Text>
          <HStack
            spacing={1.5}
            px={2.5}
            py="3px"
            borderRadius="full"
            fontSize="11px"
            fontWeight="700"
            bg={paused ? "#FFEDD5" : "#DCFCE7"}
            color={paused ? "#C2410C" : "#15803D"}
            _dark={{
              bg: paused ? "rgba(187,90,0,0.4)" : "#005236",
              color: paused ? "#FDBA74" : "#6FFBBE",
            }}
          >
            <Box
              w="6px"
              h="6px"
              borderRadius="full"
              bg={paused ? "#F59E0B" : "#22C55E"}
            />
            <Text as="span">{paused ? L("Dijeda", "Paused") : "Live · 3s"}</Text>
          </HStack>
        </HStack>

        <HStack spacing={2.5}>
          <Button
            {...secondaryBtnProps}
            leftIcon={
              <MaterialIcon
                name={paused ? "play_arrow" : "pause"}
                size={16}
              />
            }
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? L("Lanjut", "Resume") : L("Jeda", "Pause")}
          </Button>
          <Button
            {...refreshBtnProps}
            leftIcon={<MaterialIcon name="refresh" size={16} />}
            isLoading={loading}
            onClick={() => load(false)}
          >
            Refresh
          </Button>
        </HStack>
      </Flex>

      <PagePanelBody px={6} py={5}>
        {loading && !data ? (
          <Flex justify="center" py={14}>
            <Spinner />
          </Flex>
        ) : error && !data ? (
          <Box {...cardProps} p={6} textAlign="center" color="#B91C1C">
            <Text fontSize="13.5px" fontWeight="600">
              {error}
            </Text>
          </Box>
        ) : data ? (
          <VStack align="stretch" spacing={4}>
            {/* 4 Uniform VPS Identity Cards */}
            <SimpleGrid columns={{ base: 1, sm: 2, xl: 4 }} spacing={3}>
              <Flex {...cardProps} px={4} py={3.5} align="center" gap={3.5}>
                <Flex
                  w="38px"
                  h="38px"
                  borderRadius="10px"
                  align="center"
                  justify="center"
                  flexShrink={0}
                  bg="#EEF1FF"
                  color="#4338CA"
                  _dark={{ bg: "#3F447D", color: "#AEB4F4" }}
                >
                  <MaterialIcon name="public" size={20} />
                </Flex>
                <Box minW={0}>
                  <Text
                    fontSize="11px"
                    fontWeight="700"
                    letterSpacing="0.04em"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                  >
                    {L("IP Publik", "Public IP")}
                  </Text>
                  <Text
                    fontSize="15px"
                    fontWeight="700"
                    fontFamily="mono"
                    lineHeight="1.25"
                    mt={0.5}
                    isTruncated
                  >
                    {data.public_ip || "-"}
                  </Text>
                </Box>
              </Flex>

              <Flex {...cardProps} px={4} py={3.5} align="center" gap={3.5}>
                <Flex
                  w="38px"
                  h="38px"
                  borderRadius="10px"
                  align="center"
                  justify="center"
                  flexShrink={0}
                  bg="#DCFCE7"
                  color="#15803D"
                  _dark={{ bg: "#005236", color: "#6FFBBE" }}
                >
                  <MaterialIcon name="router" size={20} />
                </Flex>
                <Box minW={0}>
                  <Text
                    fontSize="11px"
                    fontWeight="700"
                    letterSpacing="0.04em"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                  >
                    {L("ISP & Lokasi", "ISP & Location")}
                  </Text>
                  <Text
                    fontSize="14px"
                    fontWeight="700"
                    lineHeight="1.25"
                    mt={0.5}
                    isTruncated
                    title={`${data.isp} · ${data.location}`}
                  >
                    {data.location || "-"}
                  </Text>
                  <Text
                    fontSize="11.5px"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                    isTruncated
                    title={data.isp}
                  >
                    {data.isp || "-"}
                  </Text>
                </Box>
              </Flex>

              <Flex {...cardProps} px={4} py={3.5} align="center" gap={3.5}>
                <Flex
                  w="38px"
                  h="38px"
                  borderRadius="10px"
                  align="center"
                  justify="center"
                  flexShrink={0}
                  bg="#EEF1FF"
                  color="#4338CA"
                  _dark={{ bg: "#3F447D", color: "#AEB4F4" }}
                >
                  <MaterialIcon name="schedule" size={20} />
                </Flex>
                <Box minW={0}>
                  <Text
                    fontSize="11px"
                    fontWeight="700"
                    letterSpacing="0.04em"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                  >
                    {L("Uptime VPS", "VPS Uptime")}
                  </Text>
                  <Text
                    fontSize="15px"
                    fontWeight="700"
                    lineHeight="1.25"
                    mt={0.5}
                    isTruncated
                  >
                    {formatUptime(data.uptime_seconds, isEn)}
                  </Text>
                </Box>
              </Flex>

              <Flex {...cardProps} px={4} py={3.5} align="center" gap={3.5}>
                <Flex
                  w="38px"
                  h="38px"
                  borderRadius="10px"
                  align="center"
                  justify="center"
                  flexShrink={0}
                  bg="#EEF1F8"
                  color="#4A5065"
                  _dark={{ bg: "#262A35", color: "#C6C5D7" }}
                >
                  <MaterialIcon name="dns" size={20} />
                </Flex>
                <Box minW={0}>
                  <Text
                    fontSize="11px"
                    fontWeight="700"
                    letterSpacing="0.04em"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                  >
                    {L("OS & Kernel", "OS & Kernel")}
                  </Text>
                  <Text
                    fontSize="14px"
                    fontWeight="700"
                    lineHeight="1.25"
                    mt={0.5}
                    isTruncated
                    title={data.os}
                  >
                    {data.os}
                  </Text>
                  <Text
                    fontSize="11.5px"
                    fontFamily="mono"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                    isTruncated
                  >
                    {data.kernel} · {data.arch}
                  </Text>
                </Box>
              </Flex>
            </SimpleGrid>

            {/* 3 Resource Cards: CPU, RAM & Swap, Storage */}
            <SimpleGrid columns={{ base: 1, lg: 3 }} spacing={4}>
              {/* CPU */}
              <Box {...cardProps} p={5}>
                <Flex justify="space-between" align="center" mb={2.5}>
                  <HStack spacing={2}>
                    <MaterialIcon name="memory" size={18} />
                    <Text fontSize="14px" fontWeight="700">
                      CPU
                    </Text>
                  </HStack>
                  <Text
                    fontSize="18px"
                    fontWeight="700"
                    fontFamily="mono"
                    color={cpuTone.light}
                    _dark={{ color: cpuTone.dark }}
                  >
                    {data.cpu.percent.toFixed(1)}%
                  </Text>
                </Flex>

                <Box
                  w="100%"
                  h="6px"
                  borderRadius="full"
                  overflow="hidden"
                  bg="#E2E6F0"
                  _dark={{ bg: "#232734" }}
                  mb={3}
                >
                  <Box
                    h="100%"
                    w={`${Math.min(100, data.cpu.percent)}%`}
                    borderRadius="full"
                    bg={cpuTone.light}
                    _dark={{ bg: cpuTone.dark }}
                    transition="width 300ms ease"
                  />
                </Box>

                <Box {...innerCardProps} px={3.5} py={2.5}>
                  <Text
                    fontSize="12px"
                    fontWeight="600"
                    isTruncated
                    title={data.cpu.model}
                  >
                    {data.cpu.model}
                  </Text>
                  <Text
                    fontSize="11.5px"
                    fontFamily="mono"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                    mt={1}
                  >
                    {data.cpu.cores} core · Load {data.cpu.load_1} / {data.cpu.load_5} / {data.cpu.load_15}
                  </Text>
                </Box>
              </Box>

              {/* RAM & Swap */}
              <Box {...cardProps} p={5}>
                <Flex justify="space-between" align="center" mb={2.5}>
                  <HStack spacing={2}>
                    <MaterialIcon name="developer_board" size={18} />
                    <Text fontSize="14px" fontWeight="700">
                      RAM &amp; Swap
                    </Text>
                  </HStack>
                  <Text
                    fontSize="18px"
                    fontWeight="700"
                    fontFamily="mono"
                    color={ramTone.light}
                    _dark={{ color: ramTone.dark }}
                  >
                    {data.memory.percent.toFixed(1)}%
                  </Text>
                </Flex>

                <Box
                  w="100%"
                  h="6px"
                  borderRadius="full"
                  overflow="hidden"
                  bg="#E2E6F0"
                  _dark={{ bg: "#232734" }}
                  mb={3}
                >
                  <Box
                    h="100%"
                    w={`${Math.min(100, data.memory.percent)}%`}
                    borderRadius="full"
                    bg={ramTone.light}
                    _dark={{ bg: ramTone.dark }}
                    transition="width 300ms ease"
                  />
                </Box>

                <Box {...innerCardProps} px={3.5} py={2.5}>
                  <Text fontSize="12px" fontWeight="600" fontFamily="mono">
                    {safeFormatBytes(data.memory.used)} / {safeFormatBytes(data.memory.total)}
                  </Text>
                  <Text
                    fontSize="11.5px"
                    fontFamily="mono"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                    mt={1}
                  >
                    Swap: {safeFormatBytes(data.memory.swap_used)} /{" "}
                    {safeFormatBytes(data.memory.swap_total)}
                  </Text>
                </Box>
              </Box>

              {/* Storage */}
              <Box {...cardProps} p={5}>
                <Flex justify="space-between" align="center" mb={2.5}>
                  <HStack spacing={2}>
                    <MaterialIcon name="storage" size={18} />
                    <Text fontSize="14px" fontWeight="700">
                      Storage
                    </Text>
                  </HStack>
                  <Text
                    fontSize="18px"
                    fontWeight="700"
                    fontFamily="mono"
                    color={diskTone.light}
                    _dark={{ color: diskTone.dark }}
                  >
                    {data.disk.percent.toFixed(1)}%
                  </Text>
                </Flex>

                <Box
                  w="100%"
                  h="6px"
                  borderRadius="full"
                  overflow="hidden"
                  bg="#E2E6F0"
                  _dark={{ bg: "#232734" }}
                  mb={3}
                >
                  <Box
                    h="100%"
                    w={`${Math.min(100, data.disk.percent)}%`}
                    borderRadius="full"
                    bg={diskTone.light}
                    _dark={{ bg: diskTone.dark }}
                    transition="width 300ms ease"
                  />
                </Box>

                <Box {...innerCardProps} px={3.5} py={2.5}>
                  <Text fontSize="12px" fontWeight="600" fontFamily="mono">
                    {safeFormatBytes(data.disk.used)} / {safeFormatBytes(data.disk.total)}
                  </Text>
                  <Text
                    fontSize="11.5px"
                    fontFamily="mono"
                    color="#687086"
                    _dark={{ color: "#8E95A9" }}
                    mt={1}
                  >
                    {safeFormatBytes(data.disk.free)} {L("tersedia", "free")} ({data.disk.mount})
                  </Text>
                </Box>
              </Box>
            </SimpleGrid>

            {/* Live Network Speed & Chart */}
            <Box {...cardProps} p={5} minW={0} overflow="hidden">
              <Flex
                justify="space-between"
                align={{ base: "stretch", md: "center" }}
                direction={{ base: "column", md: "row" }}
                gap={3}
                mb={3}
              >
                <HStack spacing={2.5} flexWrap="wrap">
                  <MaterialIcon name="speed" size={19} />
                  <Text fontSize="14.5px" fontWeight="700">
                    {L("Kecepatan Internet VPS (Real-Time)", "Real-Time VPS Network Speed")}
                  </Text>
                  <Box
                    px={2}
                    py="1px"
                    borderRadius="5px"
                    fontSize="11px"
                    fontWeight="600"
                    fontFamily="mono"
                    bg="#EEF1F8"
                    color="#687086"
                    _dark={{ bg: "#232734", color: "#8E95A9" }}
                  >
                    {data.network.interface}
                  </Box>
                </HStack>

                <HStack spacing={2.5} flexWrap="wrap">
                  <HStack
                    spacing={1.5}
                    px={3}
                    py={1}
                    borderRadius="8px"
                    bg="#EEF1FF"
                    color="#4338CA"
                    _dark={{ bg: "rgba(88,101,242,0.18)", color: "#AEB4F4" }}
                    fontSize="12.5px"
                    fontWeight="700"
                    fontFamily="mono"
                  >
                    <Text as="span">↓</Text>
                    <Text as="span">{formatSpeed(data.network.rx_bytes_per_sec)}</Text>
                  </HStack>

                  <HStack
                    spacing={1.5}
                    px={3}
                    py={1}
                    borderRadius="8px"
                    bg="#DCFCE7"
                    color="#15803D"
                    _dark={{ bg: "rgba(0,82,54,0.45)", color: "#6FFBBE" }}
                    fontSize="12.5px"
                    fontWeight="700"
                    fontFamily="mono"
                  >
                    <Text as="span">↑</Text>
                    <Text as="span">{formatSpeed(data.network.tx_bytes_per_sec)}</Text>
                  </HStack>
                </HStack>
              </Flex>

              <Box w="full" minW={0}>
                <Suspense fallback={<CircularProgress isIndeterminate />}>
                  <ReactApexChart
                    key={`monitor-net-${isDark ? "d" : "l"}`}
                    options={chartOptions}
                    series={chartSeries}
                    type="area"
                    width="100%"
                    height={270}
                  />
                </Suspense>
              </Box>

              <Flex
                mt={3}
                pt={3}
                borderTop="1px solid #E2E6F0"
                justify="space-between"
                align="center"
                flexWrap="wrap"
                gap={2}
                fontSize="12px"
                color="#687086"
                _dark={{ borderColor: "#282D3D", color: "#8E95A9" }}
              >
                <Text fontFamily="mono">
                  Hostname: {data.hostname}
                </Text>
                <HStack spacing={4} fontFamily="mono">
                  <Text>
                    {L("Total RX (boot)", "Total RX (boot)")}: {safeFormatBytes(data.network.rx_total)}
                  </Text>
                  <Text>
                    {L("Total TX (boot)", "Total TX (boot)")}: {safeFormatBytes(data.network.tx_total)}
                  </Text>
                </HStack>
              </Flex>
            </Box>
          </VStack>
        ) : null}
      </PagePanelBody>
    </PagePanel>
  );
};
