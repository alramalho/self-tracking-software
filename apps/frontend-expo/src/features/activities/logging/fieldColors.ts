import { useColors } from "@/components/ui";

// Fields in the log flow sit on Liquid Glass (iOS 26) or on the drawn sheet. Opaque greys turn
// to mush on glass, so fields are a translucent lift with an edge you can always see.
export function useFieldColors() {
  const { dark } = useColors();
  return dark
    ? {
        field: "rgba(255,255,255,0.08)",
        fieldBorder: "rgba(255,255,255,0.16)",
        dashed: "rgba(255,255,255,0.32)",
      }
    : {
        field: "rgba(255,255,255,0.78)",
        fieldBorder: "rgba(0,0,0,0.10)",
        dashed: "rgba(0,0,0,0.24)",
      };
}
