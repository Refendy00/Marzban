import { Box, Flex, HStack, Select, Text } from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import { ChangeEvent, FC } from "react";
import { useTranslation } from "react-i18next";
import { setUsersPerPageLimitSize } from "utils/userPreferenceStorage";
import { MaterialIcon } from "./MaterialIcon";

const MINIMAL_PAGE_ITEM_COUNT = 5;

function generatePageItems(total: number, current: number, width: number) {
  if (width < MINIMAL_PAGE_ITEM_COUNT) {
    throw new Error(
      `Must allow at least ${MINIMAL_PAGE_ITEM_COUNT} page items`
    );
  }
  if (width % 2 === 0) {
    throw new Error("Must allow odd number of page items");
  }
  if (total <= 0) {
    return [0];
  }
  if (total < width) {
    return [...new Array(total).keys()];
  }
  const left = Math.max(
    0,
    Math.min(total - width, current - Math.floor(width / 2))
  );
  const items: (string | number)[] = new Array(width);
  for (let i = 0; i < width; i += 1) {
    items[i] = i + left;
  }
  if ((items[0] as number) > 0) {
    items[0] = 0;
    items[1] = "prev-more";
  }
  if ((items[items.length - 1] as number) < total - 1) {
    items[items.length - 1] = total - 1;
    items[items.length - 2] = "next-more";
  }
  return items;
}

export const Pagination: FC = () => {
  const {
    filters,
    onFilterChange,
    users: { total },
  } = useDashboard();
  const { limit: perPage, offset } = filters;
  const { t } = useTranslation();

  const currentPerPage = perPage || 10;
  const page = Math.floor((offset || 0) / currentPerPage);
  const noPages = Math.ceil(total / currentPerPage);
  const pages = generatePageItems(noPages, page, 7);

  const changePage = (nextPage: number) => {
    if (nextPage < 0 || (noPages > 0 && nextPage >= noPages)) return;
    onFilterChange({
      ...filters,
      offset: nextPage * currentPerPage,
    });
  };

  const handlePageSizeChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const newLimit = parseInt(e.target.value, 10);
    onFilterChange({
      ...filters,
      offset: 0,
      limit: newLimit,
    });
    setUsersPerPageLimitSize(e.target.value);
  };

  const sizeOptions = Array.from(
    new Set([10, 25, 50, 100, currentPerPage])
  ).sort((a, b) => a - b);

  const prevDisabled = page <= 0 || noPages <= 1;
  const nextDisabled = page + 1 >= noPages || noPages <= 1;

  return (
    <Flex
      direction={{ base: "column", md: "row" }}
      alignItems="center"
      justifyContent="space-between"
      gap={3.5}
      w="full"
      pt={1}
    >
      <HStack spacing={2.5} order={{ base: 2, md: 1 }}>
        <Select
          aria-label="Items per page"
          w="74px"
          h="34px"
          fontSize="12px"
          fontWeight="500"
          borderRadius="8px"
          value={currentPerPage}
          onChange={handlePageSizeChange}
          bg="#FFFFFF"
          borderColor="#D5DAE6"
          _dark={{
            bg: "#1B1F2A",
            borderColor: "#32384A",
            color: "#DFE2F1",
          }}
        >
          {sizeOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </Select>
        <Text
          fontSize="12px"
          lineHeight="16px"
          color="#4A5065"
          _dark={{ color: "#C6C5D7" }}
          whiteSpace="nowrap"
        >
          {t("itemsPerPage")}
        </Text>
      </HStack>

      <HStack
        as="nav"
        aria-label="Pagination"
        order={{ base: 1, md: 2 }}
        spacing={0}
        h="34px"
        borderRadius="8px"
        border="1px solid #D5DAE6"
        bg="#FFFFFF"
        _dark={{ borderColor: "#32384A", bg: "#1B1F2A" }}
        overflow="hidden"
      >
        <Box
          as="button"
          type="button"
          disabled={prevDisabled}
          onClick={() => changePage(page - 1)}
          display="inline-flex"
          alignItems="center"
          h="full"
          gap={1}
          px={3}
          fontSize="12px"
          fontWeight="600"
          letterSpacing="0.3px"
          color="#4A5065"
          opacity={prevDisabled ? 0.45 : 1}
          cursor={prevDisabled ? "not-allowed" : "pointer"}
          transition="all 120ms ease-out"
          _hover={prevDisabled ? undefined : { bg: "#EEF1F8", color: "#141824" }}
          _dark={{
            color: "#C6C5D7",
            _hover: prevDisabled
              ? undefined
              : { bg: "#262A35", color: "#DFE2F1" },
          }}
        >
          <MaterialIcon name="arrow_back" size={16} />
          <span>{t("previous")}</span>
        </Box>

        {pages.map((pageIndex) => {
          if (typeof pageIndex === "string") {
            return (
              <Flex
                key={pageIndex}
                alignItems="center"
                h="full"
                px={3}
                fontSize="12px"
                fontWeight="600"
                borderLeft="1px solid #D5DAE6"
                color="#4A5065"
                _dark={{ borderColor: "#32384A", color: "#8F8FA0" }}
              >
                …
              </Flex>
            );
          }
          const isActive = pageIndex === page;
          return (
            <Box
              as="button"
              type="button"
              key={pageIndex}
              aria-current={isActive ? "page" : undefined}
              onClick={() => changePage(pageIndex)}
              display="inline-flex"
              alignItems="center"
              h="full"
              px={3.5}
              fontSize="12px"
              fontWeight="600"
              letterSpacing="0.3px"
              borderLeft="1px solid #D5DAE6"
              bg={isActive ? "#EEF1F8" : "transparent"}
              color={isActive ? "#141824" : "#4A5065"}
              transition="all 120ms ease-out"
              _hover={{ bg: "#EEF1F8", color: "#141824" }}
              _dark={{
                borderColor: "#32384A",
                bg: isActive ? "#262A35" : "transparent",
                color: isActive ? "#DFE2F1" : "#C6C5D7",
                _hover: { bg: "#262A35", color: "#DFE2F1" },
              }}
              className="tabular-nums"
            >
              {pageIndex + 1}
            </Box>
          );
        })}

        <Box
          as="button"
          type="button"
          disabled={nextDisabled}
          onClick={() => changePage(page + 1)}
          display="inline-flex"
          alignItems="center"
          h="full"
          gap={1}
          px={3}
          fontSize="12px"
          fontWeight="600"
          letterSpacing="0.3px"
          borderLeft="1px solid #D5DAE6"
          color="#4A5065"
          opacity={nextDisabled ? 0.45 : 1}
          cursor={nextDisabled ? "not-allowed" : "pointer"}
          transition="all 120ms ease-out"
          _hover={nextDisabled ? undefined : { bg: "#EEF1F8", color: "#141824" }}
          _dark={{
            borderColor: "#32384A",
            color: "#C6C5D7",
            _hover: nextDisabled
              ? undefined
              : { bg: "#262A35", color: "#DFE2F1" },
          }}
        >
          <span>{t("next")}</span>
          <MaterialIcon name="arrow_forward" size={16} />
        </Box>
      </HStack>
    </Flex>
  );
};
