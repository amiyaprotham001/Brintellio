import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    screens: {
      xs: "480px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
      "3xl": "1728px",
    },
    extend: {
      // Retain Tailwind's spacing scale and add shared layout rhythm.
      spacing: {
        18: "4.5rem",
        22: "5.5rem",
        26: "6.5rem",
        30: "7.5rem",
        inline: "var(--space-inline)",
        content: "var(--space-content)",
        gutter: "var(--page-gutter)",
        stack: "var(--space-stack)",
        section: "var(--space-section)",
        page: "var(--space-page-y)",
      },
      height: {
        control: "var(--control-height)",
        "control-sm": "var(--control-height-sm)",
        "control-lg": "var(--control-height-lg)",
      },
      width: {
        control: "var(--control-height)",
        "control-sm": "var(--control-height-sm)",
        "control-lg": "var(--control-height-lg)",
        content: "var(--content-width)",
        reading: "var(--reading-width)",
      },
      fontSize: {
        display: ["var(--type-display)", { lineHeight: "var(--leading-display)", fontWeight: "var(--weight-regular)", letterSpacing: "-0.03em" }],
        title: ["var(--type-title)", { lineHeight: "var(--leading-display)", fontWeight: "var(--weight-regular)", letterSpacing: "-0.025em" }],
        heading: ["var(--type-heading)", { lineHeight: "var(--leading-heading)", fontWeight: "var(--weight-regular)", letterSpacing: "-0.02em" }],
        subheading: ["var(--type-subheading)", { lineHeight: "var(--leading-heading)", fontWeight: "var(--weight-semibold)" }],
        reading: ["var(--type-reading)", { lineHeight: "var(--leading-reading)", fontWeight: "var(--weight-regular)" }],
        body: ["var(--type-body)", { lineHeight: "var(--leading-body)", fontWeight: "var(--weight-regular)" }],
        ui: ["var(--type-ui)", { lineHeight: "var(--leading-compact)", fontWeight: "var(--weight-regular)" }],
        caption: ["var(--type-caption)", { lineHeight: "var(--leading-compact)", fontWeight: "var(--weight-regular)" }],
        metadata: ["var(--type-metadata)", { lineHeight: "var(--leading-compact)", fontWeight: "var(--weight-medium)", letterSpacing: "0.01em" }],
        table: ["var(--type-table)", { lineHeight: "var(--leading-compact)", fontWeight: "var(--weight-regular)" }],
      },
      colors: {
        brand: {
          DEFAULT: "hsl(var(--brand))",
          foreground: "hsl(var(--brand-foreground))",
          hover: "hsl(var(--brand-hover))",
          active: "hsl(var(--brand-active))",
          soft: "hsl(var(--brand-soft))",
          "soft-foreground": "hsl(var(--brand-soft-foreground))",
        },
        border: {
          DEFAULT: "hsl(var(--border))",
          subtle: "hsl(var(--border-subtle))",
          strong: "hsl(var(--border-strong))",
        },
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        disabled: {
          DEFAULT: "hsl(var(--disabled))",
          foreground: "hsl(var(--disabled-foreground))",
        },
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
          hover: "hsl(var(--brand-hover))",
          active: "hsl(var(--brand-active))",
          soft: "hsl(var(--brand-soft))",
          "soft-foreground": "hsl(var(--brand-soft-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
          hover: "hsl(var(--secondary-hover))",
          active: "hsl(var(--secondary-active))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          hover: "hsl(var(--destructive-hover))",
          active: "hsl(var(--destructive-active))",
          soft: "hsl(var(--destructive-soft))",
          "soft-foreground": "hsl(var(--destructive-soft-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
          hover: "hsl(var(--accent-hover))",
          active: "hsl(var(--accent-active))",
        },
        surface: {
          inset: "hsl(var(--surface-inset))",
        },
        overlay: "hsl(var(--overlay))",
        document: {
          page: "hsl(var(--document-page))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
          soft: "hsl(var(--success-soft))",
          "soft-foreground": "hsl(var(--success-soft-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
          soft: "hsl(var(--warning-soft))",
          "soft-foreground": "hsl(var(--warning-soft-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
          soft: "hsl(var(--info-soft))",
          "soft-foreground": "hsl(var(--info-soft-foreground))",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
      },
      maxWidth: {
        content: "var(--content-width)",
        reading: "var(--reading-width)",
      },
      minHeight: {
        header: "var(--header-height)",
      },
      transitionTimingFunction: {
        brand: "var(--motion-ease)",
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        popover: "var(--shadow-popover)",
        dialog: "var(--shadow-dialog)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        editorial: ["var(--font-editorial)"],
      },
      transitionDuration: {
        fast: "var(--motion-fast)",
        normal: "var(--motion-normal)",
        slow: "var(--motion-slow)",
      },
    },
  },
  plugins: [],
};

export default config;
