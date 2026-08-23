export const DEFAULT_MEMBER_COLOR_CODE = "#94a3b8";

export const normalizeHexColor = (value: string): string => {
    const color = value.trim();
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)
        ? color.toLowerCase()
        : DEFAULT_MEMBER_COLOR_CODE;
};
