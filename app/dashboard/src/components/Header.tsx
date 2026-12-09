import {
  Box,
  Flex,
  HStack,
  Text,
  useColorMode,
} from "@chakra-ui/react";
import { useDashboard } from "contexts/DashboardContext";
import differenceInDays from "date-fns/differenceInDays";
import isValid from "date-fns/isValid";
import useGetUser from "hooks/useGetUser";
import { FC, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { updateThemeColor } from "utils/themeColor";
import { MaterialIcon } from "./MaterialIcon";

type HeaderProps = {
  actions?: ReactNode;
  onOpenMobileMenu?: () => void;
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

const topIconBtnProps = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  w: "36px",
  h: "36px",
  borderRadius: "8px",
  bg: "#F7F8FC",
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

export const Header: FC<HeaderProps> = ({ onOpenMobileMenu }) => {
  const { userData, getUserIsSuccess, getUserIsPending } = useGetUser();
  const isSudo =
    !getUserIsPending && getUserIsSuccess && Boolean(userData?.is_sudo);
  const { t } = useTranslation();
  const { colorMode, toggleColorMode } = useColorMode();

  const {
    isShowingSSHServer,
    isShowingXrayServer,
    isShowingDomain,
    isEditingNodes,
    isShowingNodesUsage,
    isEditingCore,
    isShowingBackup,
    isShowingTelegram,
    openOnlyPage,
  } = useDashboard();

  const pageMeta = (() => {
    if (isShowingSSHServer) return { section: "Servers", title: t("header.sshServer") };
    if (isShowingXrayServer) return { section: "Servers", title: t("header.xrayServer") };
    if (isShowingDomain) return { section: "Network", title: t("header.domain", { defaultValue: "Domain & SSL" }) };
    if (isEditingNodes) return { section: "Network", title: t("header.nodeSettings") };
    if (isShowingNodesUsage) return { section: "Network", title: t("header.nodesUsage") };
    if (isEditingCore) return { section: "System", title: "Core Settings" };
    if (isShowingBackup) return { section: "System", title: t("header.backup", { defaultValue: "Backup" }) };
    if (isShowingTelegram) return { section: "System", title: t("header.telegram", { defaultValue: "Telegram" }) };
    return { section: "Menu Utama", title: t("users") };
  })();

  return (
    <Flex
      as="header"
      position="sticky"
      top={0}
      zIndex={20}
      h="60px"
      px={{ base: 4, lg: 6 }}
      alignItems="center"
      justifyContent="space-between"
      gap={4}
      w="full"
      bg="#FFFFFF"
      borderBottom="1px solid #D5DAE6"
      _dark={{ bg: "#131722", borderColor: "#262C3D" }}
      flexShrink={0}
    >
      {/* Left: Mobile Drawer Button + Dynamic Section Breadcrumb */}
      <Flex alignItems="center" gap={3} minW={0}>
        <Box
          as="button"
          type="button"
          aria-label="Open navigation menu"
          onClick={onOpenMobileMenu}
          {...topIconBtnProps}
          display={{ base: "inline-flex", lg: "none" }}
        >
          <MaterialIcon name="menu" size={20} />
        </Box>

        <Flex direction="column" minW={0}>
          <Text
            fontSize="10px"
            fontWeight="700"
            letterSpacing="0.12em"
            textTransform="uppercase"
            color="#687086"
            _dark={{ color: "#7F849C" }}
            lineHeight="1.2"
          >
            {pageMeta.section}
          </Text>
          <Text
            as="h1"
            fontFamily="heading"
            fontSize="16px"
            lineHeight="1.25"
            fontWeight="700"
            color="#141824"
            _dark={{ color: "#E4E7F5" }}
            isTruncated
          >
            {pageMeta.title}
          </Text>
        </Flex>
      </Flex>

      {/* Right: Theme Toggle + Core Settings */}
      <HStack spacing={2}>
        <Box
          as="button"
          type="button"
          aria-label="Toggle theme"
          onClick={() => {
            updateThemeColor(colorMode === "dark" ? "light" : "dark");
            toggleColorMode();
          }}
          {...topIconBtnProps}
        >
          <MaterialIcon
            name={colorMode === "dark" ? "light_mode" : "dark_mode"}
            size={18}
          />
        </Box>

        {isSudo && (
          <Box
            as="button"
            type="button"
            aria-label="Core settings"
            onClick={() => openOnlyPage("core")}
            {...topIconBtnProps}
          >
            <MaterialIcon name="settings" size={18} />
          </Box>
        )}
      </HStack>
    </Flex>
  );
};
