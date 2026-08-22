
export const DEV_AUTH_BYPASS =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_NO_AUTH === "1";

export const DEV_USER = {
  name: "Local Dev",
  email: "dev@localhost",
  avatarUrl: null,
};
