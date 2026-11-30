import globals from "globals";
import react from "eslint-plugin-react";
export default [
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react },
    rules: {
      "no-unused-vars": "error",
      "no-undef": "error",
      "react/jsx-uses-vars": "error",
    },
  },
];
