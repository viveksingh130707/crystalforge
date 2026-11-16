import { api } from "./api";
import { requireSupabase } from "./supabase";

async function currentUserId() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Please sign in to access your account data.");
  return { client, user: data.user };
}

export async function loadUserData(path: string) {
  const { client, user } = await currentUserId();
  if (path === "/history") {
    const { data, error } = await client
      .from("prediction_history")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      created: row.created_at,
      kind: "prediction",
      inputs: row.prediction_inputs,
      result: row.prediction_results,
    }));
  }

  if (path === "/saved") {
    const { data, error } = await client
      .from("saved_materials")
      .select("*")
      .eq("user_id", user.id)
      .order("saved_at", { ascending: false });
    if (error) throw new Error(error.message);
    return Promise.all(
      (data ?? []).map(async (row) => ({
        ...row,
        created: row.saved_at,
        note: row.notes,
        material: await api("/materials/" + encodeURIComponent(row.material_id)),
      })),
    );
  }
  if (path === "/reports") {
    const { data, error } = await client
      .from("generated_reports")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return Promise.all(
      (data ?? []).map(async (row) => {
        if (row.prediction_id) {
          const { data: prediction, error: predictionError } = await client
            .from("prediction_history")
            .select("prediction_results")
            .eq("user_id", user.id)
            .eq("id", row.prediction_id)
            .maybeSingle();
          if (predictionError) throw new Error(predictionError.message);
          return { ...row, result: prediction?.prediction_results ?? null };
        }
        return { ...row, result: await api("/materials/" + encodeURIComponent(row.material_id)) };
      }),
    );
  }
  throw new Error("Unknown private data collection.");
}

export async function savePrediction(inputs: Record<string, unknown>, result: any) {
  const { client, user } = await currentUserId();
  const { data, error } = await client
    .from("prediction_history")
    .insert({
      user_id: user.id,
      material_id: result.id ?? inputs.material_id ?? null,
      prediction_inputs: inputs,
      prediction_results: result,
      model_name: "CrystalForge voltage regression",
      model_version: result.model_version ?? "unknown",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await client.from("user_activity").insert({
    user_id: user.id,
    activity_type: "prediction_created",
    resource_type: "prediction",
    resource_id: data.id,
  });
  return data.id as string;
}

export async function saveMaterial(
  materialId: string,
  materialName: string,
  notes = "",
) {
  const { client, user } = await currentUserId();
  const { error } = await client.from("saved_materials").upsert(
    {
      user_id: user.id,
      material_id: materialId,
      material_name: materialName,
      notes,
    },
    { onConflict: "user_id,material_id" },
  );
  if (error) throw new Error(error.message);
  await client.from("user_activity").insert({
    user_id: user.id,
    activity_type: "material_saved",
    resource_type: "material",
    resource_id: materialId,
  });
}

export async function updateSavedMaterial(materialId: string, notes: string) {
  const { client, user } = await currentUserId();
  const { error } = await client
    .from("saved_materials")
    .update({ notes })
    .eq("user_id", user.id)
    .eq("material_id", materialId);
  if (error) throw new Error(error.message);
}

export async function removeSavedMaterial(materialId: string) {
  const { client, user } = await currentUserId();
  const { error } = await client
    .from("saved_materials")
    .delete()
    .eq("user_id", user.id)
    .eq("material_id", materialId);
  if (error) throw new Error(error.message);
}

export async function deletePrediction(id: string) {
  const { client, user } = await currentUserId();
  const { error } = await client
    .from("prediction_history")
    .delete()
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function trackActivity(
  activityType: string,
  resourceType?: string,
  resourceId?: string,
) {
  const { client, user } = await currentUserId();
  const { error } = await client.from("user_activity").insert({
    user_id: user.id,
    activity_type: activityType,
    resource_type: resourceType ?? null,
    resource_id: resourceId ?? null,
  });
  if (error) throw new Error(error.message);
}
