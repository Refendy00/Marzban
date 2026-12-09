import {
  Badge,
  Box,
  Button,
  chakra,
  FormControl,
  FormLabel,
  HStack,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Switch,
  Text,
  useToast,
  VStack,
} from "@chakra-ui/react";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { useDashboard } from "contexts/DashboardContext";
import { FC, useCallback, useEffect, useState } from "react";
import { fetch } from "service/http";
import { Icon } from "./Icon";

const TelegramIcon = chakra(PaperAirplaneIcon, { baseStyle: { w: 5, h: 5 } });

type TelegramStatus = {
  enabled: boolean;
  configured: boolean;
  token_set: boolean;
  admin_ids: number[];
  logger_channel_id: number;
  notify_backup: boolean;
  send_backup_file: boolean;
  notify_service: boolean;
  notify_users: boolean;
};

const errorMessage = (error: any, fallback: string) =>
  error?.response?._data?.detail || error?.data?.detail || error?.message || fallback;

export const TelegramDialog: FC = () => {
  const { isShowingTelegram, onShowingTelegram, refetchUsers } = useDashboard();
  const toast = useToast();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [botToken, setBotToken] = useState("");
  const [adminIds, setAdminIds] = useState("");
  const [loggerChannelId, setLoggerChannelId] = useState("");
  const [notifyBackup, setNotifyBackup] = useState(true);
  const [sendBackupFile, setSendBackupFile] = useState(true);
  const [notifyService, setNotifyService] = useState(true);
  const [notifyUsers, setNotifyUsers] = useState(true);
  const [busy, setBusy] = useState("");

  const applyStatus = (result: TelegramStatus) => {
    setStatus(result);
    setEnabled(result.enabled);
    setAdminIds(result.admin_ids.join(", "));
    setLoggerChannelId(result.logger_channel_id ? String(result.logger_channel_id) : "");
    setNotifyBackup(result.notify_backup);
    setSendBackupFile(result.send_backup_file);
    setNotifyService(result.notify_service);
    setNotifyUsers(result.notify_users);
    setBotToken("");
  };

  const load = useCallback(async () => {
    try {
      applyStatus(await fetch("/telegram"));
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Failed to load Telegram settings"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    }
  }, [toast]);

  useEffect(() => {
    if (isShowingTelegram) load();
  }, [isShowingTelegram, load]);

  const close = () => {
    onShowingTelegram(false);
    refetchUsers();
  };

  const run = async (key: string, action: () => Promise<any>, success: string) => {
    setBusy(key);
    try {
      const result = await action();
      toast({ title: success, status: "success", isClosable: true, position: "top" });
      return result;
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Telegram operation failed"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setBusy("");
    }
  };

  const save = () =>
    run(
      "save",
      async () => {
        const result = await fetch("/telegram", {
          method: "PUT",
          body: {
            enabled,
            bot_token: botToken,
            admin_ids: adminIds
              .split(/[,\s]+/)
              .filter(Boolean)
              .map((value) => Number(value)),
            logger_channel_id: loggerChannelId ? Number(loggerChannelId) : 0,
            notify_backup: notifyBackup,
            send_backup_file: sendBackupFile,
            notify_service: notifyService,
            notify_users: notifyUsers,
          },
        });
        applyStatus(result);
      },
      "Telegram settings saved"
    );

  const toggle = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (value: boolean) => void
  ) => (
    <HStack justifyContent="space-between" alignItems="flex-start">
      <Box>
        <Text fontSize="sm" fontWeight="semibold">
          {label}
        </Text>
        <Text fontSize="xs" opacity={0.65}>
          {description}
        </Text>
      </Box>
      <Switch isChecked={checked} onChange={(event) => onChange(event.target.checked)} />
    </HStack>
  );

  return (
    <Modal isOpen={isShowingTelegram} onClose={close} size="2xl" scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3" w="full" maxH="calc(100vh - 32px)">
        <ModalHeader pt={6}>
          <HStack gap={2}>
            <Icon color="primary">
              <TelegramIcon color="white" />
            </Icon>
            <Text fontWeight="semibold" fontSize="lg">
              Telegram
            </Text>
            <Badge colorScheme={status?.configured ? "green" : "gray"}>
              {status?.configured ? "Configured" : "Not configured"}
            </Badge>
          </HStack>
        </ModalHeader>
        <ModalCloseButton mt={3} />
        <ModalBody overflowY="auto">
          <VStack align="stretch" spacing={5}>
            <Text fontSize="sm" opacity={0.72}>
              Create a bot with @BotFather, start a chat with the bot, then enter its token and
              your Telegram numeric ID. Settings apply immediately.
            </Text>

            {toggle(
              "Enable Telegram notifications",
              "Turn all Telegram notifications on or off.",
              enabled,
              setEnabled
            )}

            <FormControl>
              <FormLabel fontSize="sm">Bot Token</FormLabel>
              <Input
                name="bvpn-telegram-bot-token"
                autoComplete="new-password"
                type="password"
                placeholder={status?.token_set ? "Token saved — leave blank to keep it" : "123456:ABC..."}
                value={botToken}
                onChange={(event) => setBotToken(event.target.value)}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="sm">Admin Telegram IDs</FormLabel>
              <Input
                name="bvpn-telegram-admin-ids"
                autoComplete="off"
                placeholder="123456789, 987654321"
                value={adminIds}
                onChange={(event) => setAdminIds(event.target.value)}
              />
            </FormControl>

            <FormControl>
              <FormLabel fontSize="sm">Logger Channel ID (optional)</FormLabel>
              <Input
                name="bvpn-telegram-logger-channel-id"
                autoComplete="off"
                placeholder="-1001234567890"
                value={loggerChannelId}
                onChange={(event) => setLoggerChannelId(event.target.value)}
              />
            </FormControl>

            <VStack align="stretch" spacing={4}>
              {toggle(
                "Backup notifications",
                "Notify after the daily backup is created.",
                notifyBackup,
                setNotifyBackup
              )}
              {toggle(
                "Send backup file",
                "Attach the backup ZIP to the Telegram notification.",
                sendBackupFile,
                setSendBackupFile
              )}
              {toggle(
                "Service alerts",
                "SSH, Xray, Nginx down/recovered and disk usage above 85%.",
                notifyService,
                setNotifyService
              )}
              {toggle(
                "User alerts",
                "Users expiring within 3 days or reaching 90% data quota.",
                notifyUsers,
                setNotifyUsers
              )}
            </VStack>

            <HStack flexWrap="wrap">
              <Button size="sm" colorScheme="primary" onClick={save} isLoading={busy === "save"}>
                Save Settings
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  run("test", () => fetch("/telegram/test", { method: "POST" }), "Test message sent")
                }
                isLoading={busy === "test"}
              >
                Send Test Message
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  run(
                    "backup",
                    () => fetch("/telegram/send-latest-backup", { method: "POST" }),
                    "Latest backup sent"
                  )
                }
                isLoading={busy === "backup"}
              >
                Send Latest Backup
              </Button>
            </HStack>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" onClick={close}>
            Close
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
