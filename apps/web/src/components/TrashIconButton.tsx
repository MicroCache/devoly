import { IconButton, SvgIcon } from "@mui/material";

interface TrashIconButtonProps {
  label: string;
  disabled?: boolean;
  onClick(): void;
}

export function TrashIconButton({ label, disabled, onClick }: TrashIconButtonProps) {
  return (
    <IconButton
      aria-label={label}
      title={label}
      className="trash-icon-button"
      color="inherit"
      disabled={disabled}
      size="small"
      onClick={onClick}
    >
      <SvgIcon fontSize="small" viewBox="0 0 24 24">
        <path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 11H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z" />
      </SvgIcon>
    </IconButton>
  );
}
