import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/data/api";
import type { FollowThroughSnapshot } from "@tsw/prisma/follow-through";
import { isReprocessingActive } from "@tsw/prisma/follow-through/coach-inbox";

export const useFollowThrough = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: ["follow-through"],
    queryFn: async () =>
      (await api.get<FollowThroughSnapshot>("/follow-through")).data,
    staleTime: 15000,
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      if (isReprocessingActive(state?.monitoring?.reprocessing)) return 2500;
      if (
        state?.monitoring?.setupPlanIds?.some(
          (id) => state.supports[id]?.coaching?.role === "training",
        )
      )
        return 5000;
      return false;
    },
  });

export const useClearUnavailableDay = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (blockId: string) => {
      await api.delete(`/follow-through/unavailable-days/${encodeURIComponent(blockId)}`);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["follow-through"] });
      void client.invalidateQueries({ queryKey: ["plans"] });
      void client.invalidateQueries({ queryKey: ["coach-attention"] });
    },
  });
};

export const sessionPath = (id: string) =>
  `/follow-through/sessions/${encodeURIComponent(id)}`;
