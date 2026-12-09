import {
  Badge,
  Box,
  Button,
  chakra,
  HStack,
  Input,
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
type GoogleBackup = { id: string; name: string; created_at?: string; size: number };
type BackupStatus = {
  local: LocalBackup[];
  google: {
    configured: boolean;
    connected: boolean;
    email?: string | null;
    name?: string | null;
    folder_name: string;
    redirect_uri?: string | null;
  };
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
  const [googleFiles, setGoogleFiles] = useState<GoogleBackup[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [googleClientId, setGoogleClientId] = useState("");
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [googleRedirectUri, setGoogleRedirectUri] = useState(
    `${window.location.origin}/api/backup/google/callback`
  );
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetch("/backup");
      setStatus(result);
      if (result.google.redirect_uri) setGoogleRedirectUri(result.google.redirect_uri);
      if (result.google.connected) {
        const files = await fetch("/backup/google/files");
        setGoogleFiles(files.files || []);
      } else {
        setGoogleFiles([]);
      }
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

  const createBackup = (uploadGoogle: boolean) =>
    run(
      uploadGoogle ? "create-google" : "create",
      () => fetch("/backup/create", { method: "POST", body: { upload_google: uploadGoogle } }),
      uploadGoogle ? "Backup created and uploaded to Google Drive" : "Backup created"
    );

  const saveGoogleConfig = () =>
    run(
      "google-config",
      () =>
        fetch("/backup/google/config", {
          method: "PUT",
          body: {
            client_id: googleClientId,
            client_secret: googleClientSecret,
            redirect_uri: googleRedirectUri,
          },
        }),
      "Google OAuth configuration saved"
    );

  const connectGoogle = async () => {
    setBusy("connect");
    try {
      const result = await fetch("/backup/google/connect");
      window.open(result.url, "_blank", "noopener,noreferrer");
      toast({
        title: "Finish Google login in the new tab, then refresh this dialog",
        status: "info",
        isClosable: true,
        position: "top",
      });
    } catch (error: any) {
      toast({
        title: errorMessage(error, "Google Drive is not configured"),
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

  const restore = (label: string, action: () => Promise<any>) => {
    if (
      !window.confirm(
        `Restore ${label}? Current panel data will be backed up first, then replaced.`
      )
    ) {
      return;
    }
    run(`restore-${label}`, async () => {
      await action();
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
        const response = await window.fetch(
          `${apiBase}/backup/upload-restore`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${getAuthToken()}` },
            body: form,
          }
        );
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
            <Box border="1px solid" borderColor="gray.200" _dark={{ borderColor: "gray.700" }} borderRadius="lg" p={4}>
              <HStack justifyContent="space-between" flexWrap="wrap">
                <Box>
                  <Text fontWeight="semibold">Google Drive</Text>
                  <Text fontSize="sm" opacity={0.72}>
                    {status?.google.connected
                      ? `Connected as ${status.google.email || status.google.name || "Google account"} · ${status.google.folder_name}`
                      : status?.google.configured
                        ? "Login with Google to upload backups automatically."
                        : "Google OAuth client is not configured on this panel yet."}
                  </Text>
                  {!status?.google.connected && (
                    <VStack align="stretch" spacing={2} mt={3}>
                      <Input
                        size="sm"
                        placeholder="Google OAuth Client ID"
                        value={googleClientId}
                        onChange={(event) => setGoogleClientId(event.target.value)}
                      />
                      <Input
                        size="sm"
                        type="password"
                        placeholder="Google OAuth Client Secret"
                        value={googleClientSecret}
                        onChange={(event) => setGoogleClientSecret(event.target.value)}
                      />
                      <Input
                        size="sm"
                        placeholder="Redirect URI"
                        value={googleRedirectUri}
                        onChange={(event) => setGoogleRedirectUri(event.target.value)}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={saveGoogleConfig}
                        isLoading={busy === "google-config"}
                        isDisabled={!googleClientId || !googleClientSecret || !googleRedirectUri}
                      >
                        Save Google OAuth
                      </Button>
                    </VStack>
                  )}
                </Box>
                <Badge colorScheme={status?.google.connected ? "green" : "gray"}>
                  {status?.google.connected ? "Connected" : "Not connected"}
                </Badge>
              </HStack>
              <HStack mt={3} flexWrap="wrap">
                {!status?.google.connected ? (
                  <Button size="sm" colorScheme="primary" onClick={connectGoogle} isLoading={busy === "connect"} isDisabled={!status?.google.configured}>
                    Connect Google Drive
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => run("disconnect", () => fetch("/backup/google/disconnect", { method: "POST" }), "Google Drive disconnected")}
                    isLoading={busy === "disconnect"}
                  >
                    Disconnect
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={load} isLoading={loading}>
                  Refresh
                </Button>
              </HStack>
            </Box>

            <HStack flexWrap="wrap">
              <Button size="sm" colorScheme="primary" onClick={() => createBackup(false)} isLoading={busy === "create"}>
                Create Backup
              </Button>
              <Button
                size="sm"
                onClick={() => createBackup(true)}
                isLoading={busy === "create-google"}
                isDisabled={!status?.google.connected}
              >
                Create + Upload to Drive
              </Button>
              <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()} isLoading={busy === "upload-restore"}>
                Restore from File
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
              Auto backup {status?.auto_backup ? "daily at 03:00 UTC" : "off"} · keep {status?.retention || 7} local backups.
              Backup files contain panel data and SSH passwords, so keep them private.
            </Text>

            <Box>
              <Text fontWeight="semibold" mb={2}>Local backups</Text>
              <VStack align="stretch" spacing={2}>
                {status?.local.length ? status.local.map((backup) => (
                  <HStack key={backup.name} justifyContent="space-between" border="1px solid" borderColor="gray.200" _dark={{ borderColor: "gray.700" }} borderRadius="md" p={3} flexWrap="wrap">
                    <Box>
                      <Text fontSize="sm" fontWeight="semibold">{backup.name}</Text>
                      <Text fontSize="xs" opacity={0.65}>
                        {new Date(backup.created_at).toLocaleString()} · {formatSize(backup.size)}
                      </Text>
                    </Box>
                    <HStack flexWrap="wrap">
                      <Button size="xs" onClick={() => download(backup.name)} isLoading={busy === `download-${backup.name}`}>Download</Button>
                      <Button
                        size="xs"
                        onClick={() => run(`upload-${backup.name}`, () => fetch(`/backup/google/upload/${encodeURIComponent(backup.name)}`, { method: "POST" }), "Uploaded to Google Drive")}
                        isDisabled={!status.google.connected}
                        isLoading={busy === `upload-${backup.name}`}
                      >
                        Upload
                      </Button>
                      <Button size="xs" onClick={() => restore(backup.name, () => fetch(`/backup/restore/${encodeURIComponent(backup.name)}`, { method: "POST" }))}>Restore</Button>
                      <Button
                        size="xs"
                        colorScheme="red"
                        variant="outline"
                        onClick={() => window.confirm(`Delete ${backup.name}?`) && run(`delete-${backup.name}`, () => fetch(`/backup/${encodeURIComponent(backup.name)}`, { method: "DELETE" }), "Backup deleted")}
                      >
                        Delete
                      </Button>
                    </HStack>
                  </HStack>
                )) : <Text fontSize="sm" opacity={0.65}>No local backups yet.</Text>}
              </VStack>
            </Box>

            {status?.google.connected && (
              <Box>
                <Text fontWeight="semibold" mb={2}>Google Drive backups</Text>
                <VStack align="stretch" spacing={2}>
                  {googleFiles.length ? googleFiles.map((backup) => (
                    <HStack key={backup.id} justifyContent="space-between" border="1px solid" borderColor="gray.200" _dark={{ borderColor: "gray.700" }} borderRadius="md" p={3} flexWrap="wrap">
                      <Box>
                        <Text fontSize="sm" fontWeight="semibold">{backup.name}</Text>
                        <Text fontSize="xs" opacity={0.65}>
                          {backup.created_at ? new Date(backup.created_at).toLocaleString() : "-"} · {formatSize(backup.size)}
                        </Text>
                      </Box>
                      <HStack>
                        <Button size="xs" onClick={() => restore(backup.name, () => fetch(`/backup/google/restore/${backup.id}`, { method: "POST" }))}>Restore</Button>
                        <Button
                          size="xs"
                          colorScheme="red"
                          variant="outline"
                          onClick={() => window.confirm(`Delete ${backup.name} from Google Drive?`) && run(`gdelete-${backup.id}`, () => fetch(`/backup/google/files/${backup.id}`, { method: "DELETE" }), "Google Drive backup deleted")}
                        >
                          Delete
                        </Button>
                      </HStack>
                    </HStack>
                  )) : <Text fontSize="sm" opacity={0.65}>No Google Drive backups yet.</Text>}
                </VStack>
              </Box>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button size="sm" variant="ghost" onClick={() => onShowingBackup(false)}>Close</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};
