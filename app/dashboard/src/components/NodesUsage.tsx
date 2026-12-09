import { PagePanel, PagePanelBody } from "./PagePanel";
import {
  Box,
  Button,
  CircularProgress,
  Flex,
  Grid,
  HStack,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
  useColorMode,
} from "@chakra-ui/react";
import { FilterUsageType, useDashboard } from "contexts/DashboardContext";
import { useNodes } from "contexts/NodesContext";
import dayjs from "dayjs";
import { FC, Suspense, useCallback, useEffect, useRef, useState } from "react";
import ReactApexChart from "react-apexcharts";
import { useTranslation } from "react-i18next";
import { formatBytes } from "utils/formatByte";
import { MaterialIcon } from "./MaterialIcon";
import { UsageFilter, createUsageConfig } from "./UsageFilter";

type NodeUsageRow = {
  node_id?: number;
  node_name: string;
  uplink: number;
  downlink: number;
  total: number;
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

export type NodesUsageProps = {};

export const NodesUsage: FC<NodesUsageProps> = () => {
  const { isShowingNodesUsage } = useDashboard();
  const { fetchNodesUsage } = useNodes();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const { colorMode } = useColorMode();

  const usageTitle = t("userDialog.total");
  const [usage, setUsage] = useState(createUsageConfig(colorMode, usageTitle));
  const [rows, setRows] = useState<NodeUsageRow[]>([]);
  const [usageFilter, setUsageFilter] = useState("1m");
  const lastQueryRef = useRef<FilterUsageType>({
    start: dayjs().utc().subtract(30, "day").format("YYYY-MM-DDTHH:00:00"),
  });

  const fetchUsageWithFilter = useCallback(
    (query: FilterUsageType) => {
      lastQueryRef.current = query;
      setLoading(true);
      fetchNodesUsage(query)
        .then((data: any) => {
          const labels: string[] = [];
          const series: number[] = [];
          const list: NodeUsageRow[] = [];
          if (data && data.usages) {
            for (const key in data.usages) {
              const entry = data.usages[key];
              const uplink = Number(entry.uplink || 0);
              const downlink = Number(entry.downlink || 0);
              const total = uplink + downlink;
              series.push(total);
              labels.push(entry.node_name || `Node ${key}`);
              list.push({
                node_id: entry.node_id,
                node_name: entry.node_name || `Node ${key}`,
                uplink,
                downlink,
                total,
              });
            }
          }
          list.sort((a, b) => b.total - a.total);
          setRows(list);
          setUsage(createUsageConfig(colorMode, usageTitle, series, labels));
        })
        .finally(() => {
          setLoading(false);
        });
    },
    [colorMode, fetchNodesUsage, usageTitle]
  );

  useEffect(() => {
    if (isShowingNodesUsage) {
      fetchUsageWithFilter(lastQueryRef.current);
    }
  }, [isShowingNodesUsage, fetchUsageWithFilter]);

  const totalTraffic = rows.reduce((sum, r) => sum + r.total, 0);
  const totalUplink = rows.reduce((sum, r) => sum + r.uplink, 0);
  const totalDownlink = rows.reduce((sum, r) => sum + r.downlink, 0);

  return (
    <PagePanel isOpen={isShowingNodesUsage}>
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
            <MaterialIcon name="donut_large" size={20} />
          </Flex>
          <Text fontFamily="heading" fontSize="18px" fontWeight="600">
            Nodes Usage
          </Text>
          <Box
            px={2.5}
            py="2px"
            borderRadius="full"
            fontSize="11px"
            fontWeight="700"
            bg="#EEF1FF"
            color="#4338CA"
            _dark={{ bg: "#2B3052", color: "#AEB4F4" }}
          >
            {rows.length} server
          </Box>
        </HStack>

        <Button
          {...refreshBtnProps}
          leftIcon={<MaterialIcon name="refresh" size={16} />}
          isLoading={loading}
          onClick={() => fetchUsageWithFilter(lastQueryRef.current)}
        >
          Refresh
        </Button>
      </Flex>

      <PagePanelBody px={6} py={5}>
        <VStack align="stretch" spacing={4}>
          {/* 3 Compact Stat Cards */}
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={3}>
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
                <MaterialIcon name="data_usage" size={20} />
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
                  Total Traffic
                </Text>
                <Text fontSize="16px" fontWeight="700" lineHeight="1.2" mt={0.5}>
                  {formatBytes(totalTraffic)}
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
                <MaterialIcon name="south" size={20} />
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
                  Download
                </Text>
                <Text fontSize="16px" fontWeight="700" lineHeight="1.2" mt={0.5}>
                  {formatBytes(totalDownlink)}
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
                <MaterialIcon name="north" size={20} />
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
                  Upload
                </Text>
                <Text fontSize="16px" fontWeight="700" lineHeight="1.2" mt={0.5}>
                  {formatBytes(totalUplink)}
                </Text>
              </Box>
            </Flex>
          </SimpleGrid>

          {/* Filter Strip */}
          <Flex
            {...cardProps}
            px={5}
            py={3.5}
            justify="space-between"
            align={{ base: "stretch", md: "center" }}
            direction={{ base: "column", md: "row" }}
            gap={3}
          >
            <Text fontSize="13px" fontWeight="600" color="#687086" _dark={{ color: "#9AA3B8" }}>
              Rentang Waktu
            </Text>
            <Box w={{ base: "full", md: "auto" }} maxW="520px">
              <UsageFilter
                defaultValue={usageFilter}
                onChange={(filter, query) => {
                  setUsageFilter(filter);
                  fetchUsageWithFilter(query);
                }}
              />
            </Box>
          </Flex>

          {/* 2-Column Chart & Breakdown */}
          <Grid
            templateColumns={{ base: "1fr", lg: "1fr 1.15fr" }}
            gap={4}
            alignItems="start"
          >
            {/* Left: Donut Chart */}
            <Box {...cardProps} p={5}>
              <HStack spacing={2} mb={3}>
                <MaterialIcon name="pie_chart" size={18} />
                <Text fontSize="14px" fontWeight="700">
                  Distribusi Traffic
                </Text>
              </HStack>

              {loading && rows.length === 0 ? (
                <Flex justify="center" align="center" h="300px">
                  <Spinner />
                </Flex>
              ) : totalTraffic === 0 ? (
                <Flex
                  direction="column"
                  justify="center"
                  align="center"
                  h="280px"
                  gap={2}
                  color="#687086"
                  _dark={{ color: "#8E95A9" }}
                >
                  <MaterialIcon name="donut_large" size={36} />
                  <Text fontSize="13.5px" fontWeight="600">
                    Belum ada data traffic pada rentang waktu ini.
                  </Text>
                </Flex>
              ) : (
                <Flex justify="center" align="center" pt={2}>
                  <Box w="full" maxW="360px">
                    <Suspense fallback={<CircularProgress isIndeterminate />}>
                      <ReactApexChart
                        options={usage.options}
                        series={usage.series}
                        type="donut"
                        height="340px"
                      />
                    </Suspense>
                  </Box>
                </Flex>
              )}
            </Box>

            {/* Right: Node Breakdown */}
            <Box {...cardProps} p={5}>
              <Flex justify="space-between" align="center" mb={3.5}>
                <HStack spacing={2}>
                  <MaterialIcon name="dns" size={18} />
                  <Text fontSize="14px" fontWeight="700">
                    Rincian per Server
                  </Text>
                </HStack>
                <Text fontSize="12px" color="#687086" _dark={{ color: "#8E95A9" }}>
                  Urut traffic terbesar
                </Text>
              </Flex>

              {rows.length === 0 ? (
                <Box
                  {...innerCardProps}
                  p={6}
                  textAlign="center"
                  color="#687086"
                  _dark={{ color: "#8E95A9" }}
                >
                  <Text fontSize="13px">
                    Belum ada statistik penggunaan node yang tercatat.
                  </Text>
                </Box>
              ) : (
                <VStack align="stretch" spacing={2.5}>
                  {rows.map((row) => {
                    const pct =
                      totalTraffic > 0
                        ? Math.round((row.total / totalTraffic) * 100)
                        : 0;
                    return (
                      <Box key={row.node_name} {...innerCardProps} p={3.5}>
                        <Flex justify="space-between" align="center" gap={2} mb={1.5}>
                          <Text fontSize="13.5px" fontWeight="700">
                            {row.node_name}
                          </Text>
                          <HStack spacing={2}>
                            <Text fontSize="13px" fontWeight="700" fontFamily="mono">
                              {formatBytes(row.total)}
                            </Text>
                            <Box
                              px={2}
                              py="1px"
                              borderRadius="5px"
                              fontSize="11px"
                              fontWeight="700"
                              bg="#EEF1FF"
                              color="#4338CA"
                              _dark={{ bg: "#2B3052", color: "#AEB4F4" }}
                            >
                              {pct}%
                            </Box>
                          </HStack>
                        </Flex>

                        <Box
                          w="100%"
                          h="5px"
                          borderRadius="full"
                          overflow="hidden"
                          bg="#E2E6F0"
                          _dark={{ bg: "#232734" }}
                          mb={2}
                        >
                          <Box
                            h="100%"
                            w={`${pct}%`}
                            borderRadius="full"
                            bg="#5865F2"
                            transition="width 250ms ease"
                          />
                        </Box>

                        <HStack
                          spacing={4}
                          fontSize="12px"
                          color="#687086"
                          _dark={{ color: "#8E95A9" }}
                        >
                          <Text>↓ {formatBytes(row.downlink)}</Text>
                          <Text>↑ {formatBytes(row.uplink)}</Text>
                        </HStack>
                      </Box>
                    );
                  })}
                </VStack>
              )}
            </Box>
          </Grid>
        </VStack>
      </PagePanelBody>
    </PagePanel>
  );
};
