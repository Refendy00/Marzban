import { Box, Flex } from "@chakra-ui/react";
import { BackupDialog } from "components/BackupDialog";
import { CoreSettingsModal } from "components/CoreSettingsModal";
import { DeleteUserModal } from "components/DeleteUserModal";
import { DomainDialog } from "components/DomainDialog";
import { Filters } from "components/Filters";
import { Footer } from "components/Footer";
import { Header } from "components/Header";
import { HealthActivityDialog } from "components/HealthActivityDialog";
import { HostsDialog } from "components/HostsDialog";
import { NodesDialog } from "components/NodesModal";
import { NodesUsage } from "components/NodesUsage";
import { QRCodeDialog } from "components/QRCodeDialog";
import { ResetAllUsageModal } from "components/ResetAllUsageModal";
import { ResetUserUsageModal } from "components/ResetUserUsageModal";
import { RevokeSubscriptionModal } from "components/RevokeSubscriptionModal";
import { SSHServerDialog, XrayServerDialog } from "components/ServerDialogs";
import { TelegramDialog } from "components/TelegramDialog";
import { UserDialog } from "components/UserDialog";
import { UsersTable } from "components/UsersTable";
import { fetchInbounds, useDashboard } from "contexts/DashboardContext";
import { FC, useEffect } from "react";
import { Statistics } from "../components/Statistics";

export const Dashboard: FC = () => {
  useEffect(() => {
    useDashboard.getState().refetchUsers();
    fetchInbounds();
  }, []);

  return (
    <Flex
      direction="column"
      minH="100vh"
      maxW="1280px"
      mx="auto"
      px={{ base: 4, md: 6 }}
      py={6}
      gap={6}
    >
      <Header />
      <Flex as="main" flex="1" direction="column" gap={5}>
        <Statistics />
        <Filters />
        <UsersTable />
      </Flex>
      <UserDialog />
      <DeleteUserModal />
      <QRCodeDialog />
      <HostsDialog />
      <ResetUserUsageModal />
      <RevokeSubscriptionModal />
      <NodesDialog />
      <NodesUsage />
      <ResetAllUsageModal />
      <SSHServerDialog />
      <XrayServerDialog />
      <DomainDialog />
      <BackupDialog />
      <TelegramDialog />
      <HealthActivityDialog />
      <CoreSettingsModal />
      <Footer />
    </Flex>
  );
};

export default Dashboard;
