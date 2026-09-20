import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    mode: "dark",
    background: { default: "#101316", paper: "#161a1e" },
    primary: { main: "#7aa2f7" },
    success: { main: "#7dc49a" },
    warning: { main: "#d7a85b" },
    error: { main: "#df7373" },
    text: { primary: "#e8eaed", secondary: "#9299a2" },
    divider: "#2b3036",
  },
  typography: {
    fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: 13,
    h5: { fontSize: "1.2rem", fontWeight: 650 },
    h6: { fontSize: "0.95rem", fontWeight: 650 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  shape: { borderRadius: 7 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true, size: "small" } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiDialog: { styleOverrides: { paper: { backgroundImage: "none" } } },
  },
});
