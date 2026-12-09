import {
  Box,
  Flex,
  Heading,
  HStack,
  Text,
  useColorMode,
  VStack,
} from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import differenceInDays from "date-fns/differenceInDays";
import isValid from "date-fns/isValid";
import useGetUser from "hooks/useGetUser";
import { FC, ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { updateThemeColor } from "utils/themeColor";
import { MaterialIcon } from "./MaterialIcon";

type HeaderProps = {
  actions?: ReactNode;
};

const NOTIFICATION_KEY = "bvpn-menu-notification";
const LEGACY_NOTIFICATION_KEY = "marzban-menu-notification";

export const shouldShowDonation = (): boolean => {
  const date =
    localStorage.getItem(NOTIFICATION_KEY) ||
    localStorage.getItem(LEGACY_NOTIFICATION_KEY);
  if (!date) return true;
  try {
    if (date && isValid(parseInt(date))) {
      if (differenceInDays(new Date(), new Date(parseInt(date))) >= 7)
        return true;
      return false;
    }
    return true;
  } catch (err) {
    return true;
  }
};

const headerIconButtonProps = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  w: "36px",
  h: "36px",
  borderRadius: "8px",
  bg: "#FFFFFF",
  border: "1px solid #D5DAE6",
  color: "#4A5065",
  cursor: "pointer",
  transition: "all 120ms ease-out",
  _hover: { bg: "#EEF1F8", color: "#141824" },
  _focusVisible: {
    outline: "none",
    boxShadow: "0 0 0 2px #BEC2FF",
  },
  _dark: {
    bg: "#1B1F2A",
    borderColor: "#32384A",
    color: "#C6C5D7",
    _hover: { bg: "#262A35", color: "#DFE2F1" },
  },
};

export const Header: FC<HeaderProps> = () => {
  const { userData, getUserIsSuccess, getUserIsPending } = useGetUser();
  const navigate = useNavigate();

  const isSudo = () => {
    if (!getUserIsPending && getUserIsSuccess) {
      return userData.is_sudo;
    }
    return false;
  };

  const {
    onResetAllUsage,
    onEditingNodes,
    onShowingNodesUsage,
    onShowingSSHServer,
    onShowingXrayServer,
    onShowingDomain,
    onShowingBackup,
    onShowingTelegram,
    onShowingHealth,
  } = useDashboard();
  const { t } = useTranslation();
  const { colorMode, toggleColorMode } = useColorMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleAction = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  const navItemProps = {
    as: "button" as const,
    type: "button" as const,
    w: "full",
    display: "flex",
    alignItems: "center",
    gap: "14px",
    px: "14px",
    py: "11px",
    borderRadius: "8px",
    textAlign: "left" as const,
    color: "#141824",
    transition: "background 120ms ease-out, color 120ms ease-out",
    _hover: { bg: "#EEF1F8" },
    _dark: {
      color: "#DFE2F1",
      _hover: { bg: "#262A35" },
    },
  };

  return (
    <Flex
      as="header"
      position="relative"
      alignItems="center"
      justifyContent="space-between"
      gap={4}
      w="full"
    >
      {/* Left: Hamburger Menu Button + Users Title */}
      <Flex ref={menuContainerRef} alignItems="center" gap={3}>
        <Box
          as="button"
          type="button"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="nav-menu-popover"
          position="relative"
          onClick={() => setMenuOpen((prev) => !prev)}
          {...headerIconButtonProps}
          bg={menuOpen ? "#EEF1F8" : "#FFFFFF"}
          borderColor={menuOpen ? "#5865F2" : "#D5DAE6"}
          _dark={{
            bg: menuOpen ? "#262A35" : "#1B1F2A",
            borderColor: menuOpen ? "#BEC2FF" : "#32384A",
            color: menuOpen ? "#DFE2F1" : "#C6C5D7",
            _hover: { bg: "#262A35", color: "#DFE2F1" },
          }}
        >
          <MaterialIcon name="menu" size={18} />
          <Box
            role="status"
            aria-label="Menu indicator"
            position="absolute"
            top="-2px"
            right="-2px"
            w="8px"
            h="8px"
            borderRadius="full"
            bg="#FFB689"
          />
        </Box>

        <Heading
          as="h1"
          fontFamily="heading"
          fontSize="28px"
          lineHeight="34px"
          letterSpacing="-0.4px"
          fontWeight="700"
          color="#141824"
          _dark={{ color: "#DFE2F1" }}
        >
          {t("users")}
        </Heading>

        {/* Redesigned Navigation Menu Popover */}
        {menuOpen && (
          <Box
            as="nav"
            id="nav-menu-popover"
            aria-label="Panel navigation"
            position="absolute"
            left={0}
            top="52px"
            zIndex={9999}
            w={{ base: "calc(100vw - 32px)", sm: "320px" }}
            maxW="320px"
            bg="#FFFFFF"
            border="1px solid #D5DAE6"
            borderRadius="12px"
            overflow="hidden"
            boxShadow="0 16px 40px rgba(20, 24, 36, 0.14)"
            _dark={{
              bg: "#1B1F2A",
              borderColor: "#32384A",
              boxShadow: "0 16px 40px rgba(0, 0, 0, 0.55)",
            }}
          >
            {isSudo() && (
              <>
                <VStack align="stretch" spacing={1} p={3}>
                  <Text
                    fontSize="12px"
                    fontWeight="600"
                    letterSpacing="0.4px"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8F8FA0" }}
                    px={3}
                    py={1.5}
                  >
                    Servers
                  </Text>
                  <Box
                    {...navItemProps}
                    bg="#F7F8FC"
                    _dark={{
                      bg: "#171B26",
                      color: "#DFE2F1",
                      _hover: { bg: "#262A35" },
                    }}
                    onClick={() => handleAction(() => onShowingSSHServer(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="terminal" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.sshServer")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingXrayServer(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="hub" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.xrayServer")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingDomain(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="language" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.domain")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingBackup(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="backup" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.backup")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingTelegram(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="send" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.telegram")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingHealth(true))}
                  >
                    <Box color="#4F46E5" _dark={{ color: "#BEC2FF" }} display="flex">
                      <MaterialIcon name="monitoring" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.healthActivity")}
                    </Text>
                  </Box>
                </VStack>

                <VStack
                  align="stretch"
                  spacing={1}
                  p={3}
                  borderTop="1px solid #D5DAE6"
                  _dark={{ borderColor: "#32384A" }}
                >
                  <Text
                    fontSize="12px"
                    fontWeight="600"
                    letterSpacing="0.4px"
                    textTransform="uppercase"
                    color="#687086"
                    _dark={{ color: "#8F8FA0" }}
                    px={3}
                    py={1.5}
                  >
                    Configuration
                  </Text>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onEditingNodes(true))}
                  >
                    <Box color="#4A5065" _dark={{ color: "#C6C5D7" }} display="flex">
                      <MaterialIcon name="lan" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.nodeSettings")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onShowingNodesUsage(true))}
                  >
                    <Box color="#4A5065" _dark={{ color: "#C6C5D7" }} display="flex">
                      <MaterialIcon name="donut_large" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("header.nodesUsage")}
                    </Text>
                  </Box>
                  <Box
                    {...navItemProps}
                    onClick={() => handleAction(() => onResetAllUsage(true))}
                  >
                    <Box color="#4A5065" _dark={{ color: "#C6C5D7" }} display="flex">
                      <MaterialIcon name="restart_alt" size={22} />
                    </Box>
                    <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                      {t("resetAllUsage")}
                    </Text>
                  </Box>
                </VStack>
              </>
            )}

            <Box
              p={3}
              borderTop={isSudo() ? "1px solid #D5DAE6" : "none"}
              _dark={{ borderColor: "#32384A" }}
            >
              <Box
                as="button"
                type="button"
                w="full"
                display="flex"
                alignItems="center"
                gap="14px"
                px="14px"
                py="11px"
                borderRadius="8px"
                textAlign="left"
                color="#B91C1C"
                transition="background 120ms ease-out, color 120ms ease-out"
                _hover={{ bg: "#FEE2E2", color: "#991B1B" }}
                _dark={{
                  color: "#FFB4AB",
                  _hover: { bg: "#93000A", color: "#FFDAD6" },
                }}
                onClick={() => handleAction(() => navigate("/login"))}
              >
                <Box display="flex">
                  <MaterialIcon name="logout" size={22} />
                </Box>
                <Text fontSize="15px" fontWeight="600" lineHeight="22px">
                  {t("header.logout")}
                </Text>
              </Box>
            </Box>
          </Box>
        )}
      </Flex>

      {/* Right: Theme Toggle + Panel Settings */}
      <HStack spacing={2}>
        <Box
          as="button"
          type="button"
          aria-label="Toggle theme"
          onClick={() => {
            updateThemeColor(colorMode === "dark" ? "light" : "dark");
            toggleColorMode();
          }}
          {...headerIconButtonProps}
        >
          <MaterialIcon
            name={colorMode === "dark" ? "light_mode" : "dark_mode"}
            size={18}
          />
        </Box>

        {isSudo() && (
          <Box
            as="button"
            type="button"
            aria-label="Panel settings"
            onClick={() => {
              useDashboard.setState({ isEditingCore: true });
            }}
            {...headerIconButtonProps}
          >
            <MaterialIcon name="settings" size={18} />
          </Box>
        )}
      </HStack>
    </Flex>
  );
};
