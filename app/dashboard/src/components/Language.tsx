import {
  Box,
  Flex,
  Menu,
  MenuButton,
  MenuItem,
  MenuList,
} from "@chakra-ui/react";
import { FC, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MaterialIcon } from "./MaterialIcon";

type HeaderProps = {
  actions?: ReactNode;
};

export const Language: FC<HeaderProps> = () => {
  const { i18n } = useTranslation();

  const changeLanguage = (lang: string) => {
    i18n.changeLanguage(lang);
  };

  return (
    <Menu placement="bottom-end">
      <MenuButton
        as={Box}
        role="button"
        tabIndex={0}
        aria-label="Change language"
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        w="36px"
        h="36px"
        p={0}
        borderRadius="8px"
        cursor="pointer"
        bg="#FFFFFF"
        border="1px solid #D5DAE6"
        color="#4A5065"
        transition="all 120ms ease-out"
        _hover={{ bg: "#EEF1F8", color: "#141824" }}
        _dark={{
          bg: "#1B1F2A",
          borderColor: "#32384A",
          color: "#C6C5D7",
          _hover: { bg: "#262A35", color: "#DFE2F1" },
        }}
        sx={{
          "& > span": {
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
          },
        }}
      >
        <Flex alignItems="center" justifyContent="center" w="full" h="full">
          <MaterialIcon name="translate" size={18} />
        </Flex>
      </MenuButton>
      <MenuList minW="130px" zIndex={9999}>
        <MenuItem onClick={() => changeLanguage("en")}>English</MenuItem>
        <MenuItem onClick={() => changeLanguage("fa")}>فارسی</MenuItem>
        <MenuItem onClick={() => changeLanguage("zh-cn")}>简体中文</MenuItem>
        <MenuItem onClick={() => changeLanguage("ru")}>Русский</MenuItem>
      </MenuList>
    </Menu>
  );
};
