import {
  Box,
  Button,
  chakra,
  HStack,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  useToast,
  VStack,
} from "@chakra-ui/react";
import { ArchiveBoxIcon } from "@heroicons/react/24/outline";
import { useDashboard } from "contexts/DashboardContext";
import { FC, useCallback, useEffect, useRef, useState } from "react";
import { fetch } from "service/http";
import { getAuthToken } from "utils/authStorage";
import { Icon } from "./Icon";

const BackupIcon = chakra(ArchiveBoxIcon, { baseStyle: { w: 5, h: 5 } });

type LocalBackup = { name: string; created_at: string; size: number };
type BackupStatus = {
  local: LocalBackup[];
  auto_backup: boolean;
  retention: number;
};

const formatSize = (size: number) => {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
};

const apiBase = String(import.meta.env.VITE_BASE_API || "/api").replace(/\/$/, "");

const errorMessage = (error: any, fallback: string) =>
  error?.response?._data?.detail || error?.data?.detail || error?.message || fallback;

export const BackupDialog: FC = () => {
  const { isShowingBackup, onShowingBackup } = useDashboard();
  const toast = useToast();
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await fetch("/backup"));
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Failed to load backups"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (isShowingBackup) load();
  }, [isShowingBackup, load]);

  const run = async (key: string, action: () => Promise<any>, success: string) => {
    setBusy(key);
    try {
      await action();
      toast({ title: success, status: "success", isClosable: true, position: "top" });
      await load();
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Backup operation failed"),
        status: "error",
        isClosable: true,
        position: "top",
      });
    } finally {
      setBusy("");
    }
  };

  const download = async (name: string) => {
    setBusy(`download-${name}`);
    try {
      const response = await window.fetch(
        `${apiBase}/backup/download/${encodeURIComponent(name)}`,
        { headers: { Authorization: `Bearer ${getAuthToken()}` } }
      );
      if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error: any) {
      toast({ title: error.message, status: "error", isClosable: true, position: "top" });
    } finally {
      setBusy("");
    }
  };

  const restore = (backup: LocalBackup) => {
    if (
      !window.confirm(
        `Restore ${backup.name}? Current panel data will be backed up first, then replaced.`
      )
    ) {
      return;
    }
    run(`restore-${backup.name}`, async () => {
      await fetch(`/backup/restore/${encodeURIComponent(backup.name)}`, {
        method: "POST",
      });
      window.setTimeout(() => window.location.reload(), 1000);
    }, "Backup restored");
  };

  const uploadRestore = async (file?: File) => {
    if (!file) return;
    if (!window.confirm(`Restore uploaded backup ${file.name}?`)) return;
    const form = new FormData();
    form.append("file", file);
    await run(
      "upload-restore",
      async () => {
        const response = await window.fetch(`${apiBase}/backup/upload-restore`, {
          method: "POST",
          headers: { Authorization: `Bearer ${getAuthToken()}` },
          body: form,
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.detail || `Restore failed: HTTP ${response.status}`);
        }
        window.setTimeout(() => window.location.reload(), 1000);
      },
      "Backup restored"
    );
  };

  return (
    <Modal isOpen={isShowingBackup} onClose={() => onShowingBackup(false)} size="3xl">
      <ModalOverlay bg="blackAlpha.300" backdropFilter="blur(10px)" />
      <ModalContent mx="3" w="full">
        <ModalHeader pt={6}>
          <HStack gap={2}>
            <Icon color="primary">
              <BackupIcon color="white" />
            </Icon>
            <Text fontWeight="semibold" fontSize="lg">
              Backup
            </Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton mt={3} />
        <ModalBody>
          <VStack align="stretch" spacing={5}>
            <HStack flexWrap="wrap">
              <Button
                size="sm"
                colorScheme="primary"
                onClick={() =>
                  run(
                    "create",
                    () => fetch("/backup/create", { method: "POST", body: {} }),
                    "Backup created"
                  )
                }
                isLoading={busy === "create"}
              >
                Create Backup
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fileInput.current?.click()}
                isLoading={busy === "upload-restore"}
              >
                Restore from File
              </Button>
              <Button size="sm" variant="ghost" onClick={load} isLoading={loading}>
                Refresh
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(event) => uploadRestore(event.target.files?.[0])}
              />
            </HStack>
            <Text fontSize="sm" opacity={0.72}>
              Local backup only. Auto backup {status?.auto_backup ? "daily at 03:00 UTC" : "off"} ·
              keep {status?.retention || 7} backups. Backup files contain panel data and SSH
              passwords, so keep them private.
            </Text>

            <Box>
              <Text fontWeight="semibold" mb={2}>
                Local backups
              </Text>
              <VStack align="stretch" spacing={2}>
                {status?.local.length ? (
                  status.local.map((backup) => (
                    <HStack
                      key={backup.name}
                      justifyContent="space-between"
                      border="1px solid"
                      borderColor="gray.200"
                      _dark={{ borderColor: "gray.700" }}
                      borderRadius="md"
                      p={3}
                      flexWrap="wrap"
                    >
                      <Box>
                        <Text fontSize="sm" fontWeight="semibold">
                          {backup.name}
                        </Text>
                        <Text fontSize="xs" opacity={0.65}>
                          {new Date(backup.created_at).toLocaleString()} · {formatSize(backup.size)}
                        </Text>
                      </Box>
                      <HStack flexWrap="wrap">
                        <Button
                          size="xs"
                          onClick={() => download(backup.name)}
                          isLoading={busy === `download-${backup.name}`}
                        >
                          Download
                        </Button>
                        <Button size="xs" onClick={() => restore(backup)}>
                          Restore
                        </Button>
                        <Button
                          size="xs"
                          colorScheme="red"
                          variant="outline"
                          onClick={() =>
                            window.confirm(`Delete ${backup.name}?`) &&
                            run(
                              `delete-${backup.name}`,
                              () =>
                                fetch(`/backup/${encodeURIComponent(backup.name)}`, {
                                  method: "DELETE",
                                }),
                              "Backup deleted"
                            )
                          }
                        >
                          Delete
                        </Button>
                      </HStack>
                    </HStack>
                  ))
                ) : (
                  <Text fontSize="sm" opacity={0.65}>
                    No local backups yet.
                  </Text>
                )}
              </VStack>
            </Box>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" onClick={() => onShowingBackup(false)}>
            Close
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
