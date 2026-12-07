import { Box } from "@chakra-ui/react";
import { FC } from "react";

type UserStatusProps = {
  lastOnline?: string | null;
};

const convertDateFormat = (lastOnline?: string | null): number | null => {
  if (!lastOnline) return null;
  const date = new Date(
    lastOnline.endsWith("Z") ? lastOnline : `${lastOnline}Z`
  );
  return Math.floor(date.getTime() / 1000);
};

export const OnlineBadge: FC<UserStatusProps> = ({ lastOnline }) => {
  const currentTimeInSeconds = Math.floor(Date.now() / 1000);
  const unixTime = convertDateFormat(lastOnline);

  if (unixTime !== null && currentTimeInSeconds - unixTime <= 60) {
    return (
      <Box
        role="status"
        aria-label="Online"
        bg="#10B981"
        _dark={{ bg: "#4EDEA3" }}
        className="circle pulse green"
      />
    );
  }

  return (
    <Box
      role="status"
      aria-label="Offline"
      bg="#9CA3AF"
      _dark={{ bg: "#8F8FA0" }}
      className="circle"
    />
  );
};
