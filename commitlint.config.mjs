export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "footer-leading-blank": [0],
    "body-leading-blank": [2, "always"],
  },
};
