import {
  Alert,
  AlertDescription,
  AlertIcon,
  Box,
  Button,
  chakra,
  Flex,
  FormControl,
  Heading,
  HStack,
  Text,
  useColorMode,
  VStack,
} from "@chakra-ui/react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ReactComponent as Logo } from "assets/logo.svg";
import { Footer } from "components/Footer";
import { Input } from "components/Input";
import { Language } from "components/Language";
import { MaterialIcon } from "components/MaterialIcon";
import { FC, useEffect, useState } from "react";
import { FieldValues, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { fetch } from "service/http";
import { removeAuthToken, setAuthToken } from "utils/authStorage";
import { updateThemeColor } from "utils/themeColor";
import { z } from "zod";

const schema = z.object({
  username: z.string().min(1, "login.fieldRequired"),
  password: z.string().min(1, "login.fieldRequired"),
});

export const LogoIcon = chakra(Logo, {
  baseStyle: {
    strokeWidth: "10px",
    w: 12,
    h: 12,
  },
});

export const Login: FC = () => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { colorMode, toggleColorMode } = useColorMode();
  const location = useLocation();
  const {
    register,
    formState: { errors },
    handleSubmit,
  } = useForm({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    removeAuthToken();
    if (location.pathname !== "/login") {
      navigate("/login", { replace: true });
    }
  }, []);

  const login = (values: FieldValues) => {
    setError("");
    const formData = new FormData();
    formData.append("username", values.username);
    formData.append("password", values.password);
    formData.append("grant_type", "password");
    setLoading(true);
    fetch("/admin/token", { method: "post", body: formData })
      .then(({ access_token: token }) => {
        setAuthToken(token);
        navigate("/");
      })
      .catch((err) => {
        setError(err?.response?._data?.detail || "Login failed");
      })
      .finally(setLoading.bind(null, false));
  };

  return (
    <Flex
      direction="column"
      justifyContent="space-between"
      minH="100vh"
      maxW="1280px"
      mx="auto"
      px={6}
      py={6}
      w="full"
    >
      <HStack justifyContent="flex-end" w="full" spacing={2}>
        <Box
          as="button"
          type="button"
          aria-label="Toggle theme"
          onClick={() => {
            updateThemeColor(colorMode === "dark" ? "light" : "dark");
            toggleColorMode();
          }}
          display="inline-flex"
          alignItems="center"
          justifyContent="center"
          w="36px"
          h="36px"
          borderRadius="8px"
          bg="#FFFFFF"
          border="1px solid #D5DAE6"
          color="#4A5065"
          _hover={{ bg: "#EEF1F8", color: "#141824" }}
          _dark={{
            bg: "#1B1F2A",
            borderColor: "#32384A",
            color: "#C6C5D7",
            _hover: { bg: "#262A35", color: "#DFE2F1" },
          }}
        >
          <MaterialIcon
            name={colorMode === "dark" ? "light_mode" : "dark_mode"}
            size={18}
          />
        </Box>
        <Language />
      </HStack>

      <Flex w="full" justifyContent="center" alignItems="center" py={8}>
        <Box
          w="full"
          maxW="380px"
          bg="#FFFFFF"
          border="1px solid #D5DAE6"
          _dark={{ bg: "#1B1F2A", borderColor: "#32384A" }}
          borderRadius="16px"
          p={8}
        >
          <VStack alignItems="center" spacing={2} w="full">
            <LogoIcon />
            <Heading
              as="h1"
              fontFamily="heading"
              fontSize="22px"
              lineHeight="28px"
              fontWeight="700"
              textAlign="center"
            >
              {t("login.loginYourAccount")}
            </Heading>
            <Text
              fontSize="13px"
              color="#4A5065"
              _dark={{ color: "#C6C5D7" }}
              textAlign="center"
            >
              {t("login.welcomeBack")}
            </Text>
          </VStack>
          <Box w="full" pt={6}>
            <form onSubmit={handleSubmit(login)}>
              <VStack spacing={3}>
                <FormControl>
                  <Input
                    w="full"
                    placeholder={t("username")}
                    {...register("username")}
                    error={
                      errors?.username?.message
                        ? t(errors.username.message as string)
                        : undefined
                    }
                  />
                </FormControl>
                <FormControl>
                  <Input
                    w="full"
                    type="password"
                    placeholder={t("password")}
                    {...register("password")}
                    error={
                      errors?.password?.message
                        ? t(errors.password.message as string)
                        : undefined
                    }
                  />
                </FormControl>
                {error && (
                  <Alert status="error" rounded="md">
                    <AlertIcon />
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
                <Button
                  isLoading={loading}
                  type="submit"
                  w="full"
                  h="40px"
                  colorScheme="primary"
                  leftIcon={<MaterialIcon name="login" size={18} />}
                >
                  {t("login")}
                </Button>
              </VStack>
            </form>
          </Box>
        </Box>
      </Flex>

      <Footer />
    </Flex>
  );
};

export default Login;
