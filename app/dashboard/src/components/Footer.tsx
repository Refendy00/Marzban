import { Box, BoxProps, Link, Text } from "@chakra-ui/react";
import { ORGANIZATION_URL, REPO_URL } from "constants/Project";
import { useDashboard } from "contexts/DashboardContext";
import { FC } from "react";

export const Footer: FC<BoxProps> = (props) => {
  const { version } = useDashboard();
  return (
    <Box as="footer" w="full" pt={6} pb={2} textAlign="center" {...props}>
      <Text
        fontSize="12px"
        lineHeight="16px"
        letterSpacing="0.1px"
        color="#6E748A"
        _dark={{ color: "#8F8FA0" }}
      >
        <Link
          href={REPO_URL}
          isExternal
          color="#5865F2"
          _dark={{ color: "#BEC2FF" }}
          fontWeight="500"
        >
          Bvpn
        </Link>
        {version ? ` (v${version}), ` : ", "}
        Made with{" "}
        <Text
          as="span"
          color="#E53E3E"
          _dark={{ color: "#FFB4AB" }}
          aria-hidden="true"
        >
          ♥
        </Text>{" "}
        in{" "}
        <Link
          href={ORGANIZATION_URL}
          isExternal
          color="#5865F2"
          _dark={{ color: "#BEC2FF" }}
          fontWeight="500"
        >
          Gozargah
        </Link>
      </Text>
    </Box>
  );
};
