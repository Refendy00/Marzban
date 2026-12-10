import { Flex } from "@chakra-ui/react";
import { BackupDialog } from "components/BackupDialog";
import { CoreSettingsModal } from "components/CoreSettingsModal";
import { DeleteUserModal } from "components/DeleteUserModal";
import { DomainDialog } from "components/DomainDialog";
import { Filters } from "components/Filters";
import { Footer } from "components/Footer";
import { Header } from "components/Header";
import { MonitorDialog } from "components/MonitorDialog";
import { NodesDialog } from "components/NodesModal";
import { NodesUsage } from "components/NodesUsage";
import { QRCodeDialog } from "components/QRCodeDialog";
import { ResetAllUsageModal } from "components/ResetAllUsageModal";
import { ResetUserUsageModal } from "components/ResetUserUsageModal";
import { RevokeSubscriptionModal } from "components/RevokeSubscriptionModal";
import { SSHServerDialog, XrayServerDialog } from "components/ServerDialogs";
import { Sidebar } from "components/Sidebar";
import { TelegramDialog } from "components/TelegramDialog";
import { UserDialog } from "components/UserDialog";
import { UsersTable } from "components/UsersTable";
import { fetchInbounds, useDashboard } from "contexts/DashboardContext";
import { FC, useEffect, useState } from "react";
import { Statistics } from "../components/Statistics";

const SIDEBAR_STORAGE_KEY = "bvpn-sidebar-collapsed";

export const Dashboard: FC = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    isShowingSSHServer,
    isShowingXrayServer,
    isShowingMonitor,
    isShowingDomain,
    isEditingNodes,
    isShowingNodesUsage,
    isEditingCore,
    isShowingBackup,
    isShowingTelegram,
  } = useDashboard();

  const isUsersView =
    !isShowingSSHServer &&
    !isShowingXrayServer &&
    !isShowingMonitor &&
    !isShowingDomain &&
    !isEditingNodes &&
    !isShowingNodesUsage &&
    !isEditingCore &&
    !isShowingBackup &&
    !isShowingTelegram;

  useEffect(() => {
    useDashboard.getState().refetchUsers();
    fetchInbounds();
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  return (
    <Flex
      minH="100vh"
      w="full"
      bg="#F4F6FB"
      _dark={{ bg: "#0D111A" }}
    >
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <Flex direction="column" flex="1" minW={0} minH="100vh">
        <Header onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <Flex
          as="main"
          flex="1"
          direction="column"
          w="full"
          px={{ base: 2, sm: 3, lg: 6 }}
          py={{ base: 3, lg: 5 }}
          gap={{ base: 3.5, lg: 5 }}
        >
          {isUsersView && (
            <>
              <Statistics />
              <Filters />
              <UsersTable />
            </>
          )}
          <SSHServerDialog />
          <XrayServerDialog />
          <MonitorDialog />
          <DomainDialog />
          <NodesDialog />
          <NodesUsage />
          <CoreSettingsModal />
          <BackupDialog />
          <TelegramDialog />
        </Flex>

        <Footer />
      </Flex>

      {/* True quick-action modals */}
      <UserDialog />
      <DeleteUserModal />
      <QRCodeDialog />
      <ResetUserUsageModal />
      <RevokeSubscriptionModal />
      <ResetAllUsageModal />
    </Flex>
  );
};

export default Dashboard;
