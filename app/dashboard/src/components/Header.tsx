import {
  Box,
  Flex,
  Heading,
  HStack,
  Link as ChakraLink,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
  Text,
  useColorMode,
} from "@chakra-ui/react";
import { DONATION_URL, REPO_URL } from "constants/Project";
import { useDashboard } from "contexts/DashboardContext";
import differenceInDays from "date-fns/differenceInDays";
import isValid from "date-fns/isValid";
import useGetUser from "hooks/useGetUser";
import { FC, ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { numberWithCommas } from "utils/formatByte";
import { updateThemeColor } from "utils/themeColor";
import { Language } from "./Language";
import { MaterialIcon } from "./MaterialIcon";

type HeaderProps = {
  actions?: ReactNode;
};

const NOTIFICATION_KEY = "marzban-menu-notification";
const STAR_CACHE_KEY = "bvpn-github-stars";

export const shouldShowDonation = (): boolean => {
  const date = localStorage.getItem(NOTIFICATION_KEY);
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

  const isSudo = () => {
    if (!getUserIsPending && getUserIsSuccess) {
      return userData.is_sudo;
    }
    return false;
  };

  const {
    onEditingHosts,
    onResetAllUsage,
    onEditingNodes,
    onShowingNodesUsage,
    onShowingSSHServer,
    onShowingXrayServer,
  } = useDashboard();
  const { t } = useTranslation();
  const { colorMode, toggleColorMode } = useColorMode();
  const [showDonationNotif, setShowDonationNotif] = useState(
    shouldShowDonation()
  );
  const [stars, setStars] = useState<number | null>(() => {
    const cached = localStorage.getItem(STAR_CACHE_KEY);
    return cached ? parseInt(cached, 10) : 7559;
  });

  useEffect(() => {
    let cancelled = false;
    window
      .fetch("https://api.github.com/repos/Gozargah/Marzban")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.stargazers_count === "number") {
          setStars(data.stargazers_count);
          localStorage.setItem(STAR_CACHE_KEY, String(data.stargazers_count));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOnClose = () => {
    localStorage.setItem(NOTIFICATION_KEY, new Date().getTime().toString());
    setShowDonationNotif(false);
  };

  return (
    <Flex
      as="header"
      alignItems="center"
      justifyContent="space-between"
      gap={4}
      w="full"
    >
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

      <HStack spacing={2}>
        <ChakraLink
          href={REPO_URL}
          isExternal
          display={{ base: "none", sm: "inline-flex" }}
          alignItems="center"
          borderRadius="8px"
          border="1px solid #D5DAE6"
          bg="#FFFFFF"
          overflow="hidden"
          textDecoration="none !important"
          transition="all 120ms ease-out"
          _hover={{ bg: "#EEF1F8" }}
          _dark={{
            borderColor: "#32384A",
            bg: "#1B1F2A",
            _hover: { bg: "#262A35" },
          }}
        >
          <HStack
            spacing={1.5}
            px={2.5}
            h="34px"
            bg="#EEF1F8"
            color="#141824"
            _dark={{ bg: "#262A35", color: "#DFE2F1" }}
          >
            <MaterialIcon name="star" size={16} />
            <Text fontSize="12px" fontWeight="600" letterSpacing="0.4px">
              Star
            </Text>
          </HStack>
          {stars !== null && (
            <Text
              fontSize="12px"
              fontWeight="600"
              letterSpacing="0.4px"
              px={2.5}
              color="#4A5065"
              _dark={{ color: "#C6C5D7" }}
              className="tabular-nums"
            >
              {numberWithCommas(stars)}
            </Text>
          )}
        </ChakraLink>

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

        <Language />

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

        <Menu placement="bottom-end">
          <MenuButton
            as={Box}
            role="button"
            tabIndex={0}
            aria-label="Open menu"
            position="relative"
            sx={{
              "& > span": {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: "100%",
              },
            }}
            {...headerIconButtonProps}
          >
            <Flex alignItems="center" justifyContent="center">
              <MaterialIcon name="menu" size={18} />
            </Flex>
            {showDonationNotif && (
              <Box
                role="status"
                aria-label="New update available"
                position="absolute"
                top="-2px"
                right="-2px"
                w="8px"
                h="8px"
                borderRadius="full"
                bg="#FFB689"
              />
            )}
          </MenuButton>
          <MenuList minW="190px" zIndex={99999}>
            {isSudo() && (
              <>
                <MenuItem
                  icon={<MaterialIcon name="terminal" size={16} />}
                  onClick={() => onShowingSSHServer(true)}
                >
                  {t("header.sshServer")}
                </MenuItem>
                <MenuItem
                  icon={<MaterialIcon name="router" size={16} />}
                  onClick={() => onShowingXrayServer(true)}
                >
                  {t("header.xrayServer")}
                </MenuItem>
                <MenuItem
                  icon={<MaterialIcon name="dns" size={16} />}
                  onClick={() => onEditingHosts(true)}
                >
                  {t("header.hostSettings")}
                </MenuItem>
                <MenuItem
                  icon={<MaterialIcon name="hub" size={16} />}
                  onClick={() => onEditingNodes(true)}
                >
                  {t("header.nodeSettings")}
                </MenuItem>
                <MenuItem
                  icon={<MaterialIcon name="donut_small" size={16} />}
                  onClick={() => onShowingNodesUsage(true)}
                >
                  {t("header.nodesUsage")}
                </MenuItem>
                <MenuItem
                  icon={<MaterialIcon name="restart_alt" size={16} />}
                  onClick={() => onResetAllUsage(true)}
                >
                  {t("resetAllUsage")}
                </MenuItem>
              </>
            )}
            <Link to={DONATION_URL} target="_blank">
              <MenuItem
                icon={<MaterialIcon name="volunteer_activism" size={16} />}
                position="relative"
                onClick={handleOnClose}
              >
                {t("header.donation")}
                {showDonationNotif && (
                  <Box
                    position="absolute"
                    top="12px"
                    right="12px"
                    w="8px"
                    h="8px"
                    borderRadius="full"
                    bg="#FFB689"
                  />
                )}
              </MenuItem>
            </Link>
            <Link to="/login">
              <MenuItem icon={<MaterialIcon name="logout" size={16} />}>
                {t("header.logout")}
              </MenuItem>
            </Link>
          </MenuList>
        </Menu>
      </HStack>
    </Flex>
  );
};
