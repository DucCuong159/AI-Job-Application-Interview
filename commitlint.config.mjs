export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "type-enum": [
      2,
      "always",
      [
        "feat",
        "fix",
        "refactor",
        "perf",
        "test",
        "chore",
        "docs",
        "ci",
        "build",
        "style",
        "revert",
      ],
    ],
  },
};
