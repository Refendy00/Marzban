import {
  Box,
  BoxProps,
  Button,
  chakra,
  Flex,
  HStack,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Spinner,
} from "@chakra-ui/react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import classNames from "classnames";
import { useDashboard } from "contexts/DashboardContext";
import debounce from "lodash.debounce";
import React, { FC, useState } from "react";
import { useTranslation } from "react-i18next";
import { MaterialIcon } from "./MaterialIcon";

export const ReloadIcon = chakra(ArrowPathIcon, {
  baseStyle: {
    w: 4,
    h: 4,
  },
});

export type FilterProps = {} & BoxProps;

const setSearchField = debounce((search: string) => {
  useDashboard.getState().onFilterChange({
    ...useDashboard.getState().filters,
    offset: 0,
    search,
  });
}, 300);

export const Filters: FC<FilterProps> = ({ ...props }) => {
  const { loading, filters, onFilterChange, refetchUsers, onCreateUser } =
    useDashboard();
  const { t } = useTranslation();
  const [search, setSearch] = useState(filters.search || "");

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setSearchField(e.target.value);
  };

  const clear = () => {
    setSearch("");
    onFilterChange({
      ...filters,
      offset: 0,
      search: "",
    });
  };

  return (
    <Flex
      as="section"
      id="filters"
      aria-label="User filters and actions"
      direction={{ base: "column", md: "row" }}
      alignItems={{ base: "stretch", md: "center" }}
      justifyContent="space-between"
      gap={3}
      w="full"
      {...props}
    >
      <InputGroup
        w={{ base: "full", md: "320px" }}
        order={{ base: 2, md: 1 }}
      >
        <InputLeftElement pointerEvents="none" h="38px" pl={1}>
          <Box color="#6E748A" _dark={{ color: "#8F8FA0" }} display="inline-flex">
            <MaterialIcon name="search" size={18} />
          </Box>
        </InputLeftElement>
        <Input
          id="user-search"
          type="search"
          placeholder={t("search")}
          value={search}
          onChange={onChange}
          h="38px"
          pl="36px"
          pr="36px"
          fontSize="14px"
          borderRadius="8px"
          bg="#FFFFFF"
          borderColor="#D5DAE6"
          _placeholder={{ color: "#6E748A" }}
          _focusVisible={{
            borderColor: "#5865F2",
            boxShadow: "0 0 0 1px #5865F2",
          }}
          _dark={{
            bg: "#1B1F2A",
            borderColor: "#32384A",
            color: "#DFE2F1",
            _placeholder: { color: "#8F8FA0" },
            _focusVisible: {
              borderColor: "#BEC2FF",
              boxShadow: "0 0 0 1px #BEC2FF",
            },
          }}
        />
        <InputRightElement h="38px" pr={1}>
          {loading ? (
            <Spinner size="xs" color="#BEC2FF" />
          ) : filters.search && filters.search.length > 0 ? (
            <Box
              as="button"
              type="button"
              onClick={clear}
              aria-label="Clear search"
              display="inline-flex"
              alignItems="center"
              justifyContent="center"
              p={1}
              borderRadius="4px"
              color="#8F8FA0"
              _hover={{ color: "#DFE2F1" }}
            >
              <MaterialIcon name="close" size={16} />
            </Box>
          ) : null}
        </InputRightElement>
      </InputGroup>

      <HStack
        spacing={2.5}
        justifyContent="flex-end"
        order={{ base: 1, md: 2 }}
      >
        <Box
          as="button"
          type="button"
          aria-label="Refresh users"
          disabled={loading}
          onClick={refetchUsers}
          display="inline-flex"
          alignItems="center"
          justifyContent="center"
          w="38px"
          h="38px"
          borderRadius="8px"
          bg="#FFFFFF"
          border="1px solid #D5DAE6"
          color="#4A5065"
          transition="all 120ms ease-out"
          _hover={{ bg: "#EEF1F8", color: "#141824" }}
          _dark={{
            bg: "#1B1F2A",
            borderColor: "#32384A",
            color: "#C6C5D7",
            _hover: { bg: "#262A35", color: "#DFE2F1" },
          }}
        >
          <MaterialIcon
            name="refresh"
            size={18}
            className={classNames({ "animate-spin": loading })}
          />
        </Box>

        <Button
          type="button"
          onClick={() => onCreateUser(true)}
          h="38px"
          px={5}
          borderRadius="8px"
          bg="#5865F2"
          color="#FFFDFF"
          fontSize="14px"
          fontWeight="600"
          letterSpacing="0.1px"
          _hover={{ bg: "#3F4CDA" }}
          _active={{ bg: "#313CB8" }}
        >
          {t("createUser")}
        </Button>
      </HStack>
    </Flex>
  );
};
