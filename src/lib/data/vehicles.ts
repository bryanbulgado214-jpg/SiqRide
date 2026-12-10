"use server";

import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { parseStay } from "@/lib/format-dates";

export interface VehicleSearchParams {
  /** One of the six towns (00021) */
  town?: string;
  /** Free text, for older links */
  location?: string;
  type?: string;
  pickupDate?: string;
  returnDate?: string;
  /** Daily rate limits, in pesos */
  minPrice?: number;
  maxPrice?: number;
  sort?: SearchSort;
}

export type SearchSort = "recommended" | "price_asc" | "price_desc" | "rating";

type VehicleRow = Omit<VehicleWithOwner, "avg_vehicle_rating" | "review_count">;

export interface VehicleWithOwner {
  id: string;
  type: string;
  make: string;
  model: string;
  year: number;
  plate_number: string;
  daily_rate: number;
  location: string;
  town: string | null;
  description: string | null;
  status: string;
  owner_id: string;
  created_at: string;
  owner: {
    full_name: string;
    avatar_url: string | null;
    /** Set for approved rental businesses (00017) */
    business_name: string | null;
    listed_vehicles: number;
  } | null;
  photos: { photo_url: string; sort_order: number }[];
  avg_vehicle_rating: number | null;
  review_count: number;
}

export async function searchVehicles(
  params: VehicleSearchParams
): Promise<VehicleWithOwner[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  let query = supabase
    .from("vehicles")
    .select(
      `
      *,
      owner:public_profiles!vehicles_owner_id_fkey(full_name, avatar_url, business_name, listed_vehicles),
      photos:vehicle_photos(photo_url, sort_order)
    `
    )
    .eq("status", "approved")
    .order("created_at", { ascending: false });

  if (params.town) query = query.eq("town", params.town);
  if (params.location) {
    query = query.ilike("location", `%${params.location}%`);
  }

  if (params.type) {
    query = query.eq("type", params.type);
  }
  if (params.minPrice && params.minPrice > 0) query = query.gte("daily_rate", params.minPrice);
  if (params.maxPrice && params.maxPrice > 0) query = query.lte("daily_rate", params.maxPrice);

  // With dates, leave out vehicles booked or blocked for them (00019)
  const stay = parseStay(params.pickupDate, params.returnDate);
  if (stay) {
    const { data: taken } = await supabase.rpc("get_unavailable_vehicle_ids", {
      p_pickup: stay.pickup,
      p_return: stay.return,
    });
    const ids = ((taken as string[] | null) ?? []).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (ids.length) query = query.not("id", "in", `(${ids.join(",")})`);
  }

  const { data, error } = await query;

  if (error || !data) return [];
  // The Supabase client has no generated Database types yet, so rows are untyped.
  const rows = data as VehicleRow[];

  const vehicleIds = rows.map((v) => v.id);

  // Fetch aggregate ratings
  const { data: reviews } = await supabase
    .from("reviews")
    .select("vehicle_id, vehicle_rating")
    .in("vehicle_id", vehicleIds);

  const ratingMap = new Map<string, { sum: number; count: number }>();
  (reviews as { vehicle_id: string; vehicle_rating: number }[] | null)?.forEach((r) => {
    const entry = ratingMap.get(r.vehicle_id) ?? { sum: 0, count: 0 };
    entry.sum += r.vehicle_rating;
    entry.count += 1;
    ratingMap.set(r.vehicle_id, entry);
  });

  const results = rows.map((v) => {
    const rating = ratingMap.get(v.id);
    return {
      ...v,
      owner: v.owner as VehicleWithOwner["owner"],
      photos: (v.photos as VehicleWithOwner["photos"]) ?? [],
      avg_vehicle_rating: rating
        ? Math.round((rating.sum / rating.count) * 10) / 10
        : null,
      review_count: rating?.count ?? 0,
    };
  });

  switch (params.sort) {
    case "price_asc":
      return results.sort((a, b) => a.daily_rate - b.daily_rate);
    case "price_desc":
      return results.sort((a, b) => b.daily_rate - a.daily_rate);
    case "rating":
      // Rated vehicles first, best first; more reviews break ties
      return results.sort(
        (a, b) =>
          (b.avg_vehicle_rating ?? -1) - (a.avg_vehicle_rating ?? -1) || b.review_count - a.review_count
      );
    default:
      return results; // newest listings first
  }
}

export async function getVehicle(
  id: string
): Promise<VehicleWithOwner | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("vehicles")
    .select(
      `
      *,
      owner:public_profiles!vehicles_owner_id_fkey(full_name, avatar_url, business_name, listed_vehicles),
      photos:vehicle_photos(photo_url, sort_order)
    `
    )
    .eq("id", id)
    .single();

  if (error || !data) return null;

  const { data: reviews } = await supabase
    .from("reviews")
    .select("vehicle_rating")
    .eq("vehicle_id", id);

  const count = reviews?.length ?? 0;
  const sum =
    (reviews as { vehicle_rating: number }[] | null)?.reduce((a, r) => a + r.vehicle_rating, 0) ?? 0;

  return {
    ...data,
    owner: data.owner as VehicleWithOwner["owner"],
    photos: (data.photos as VehicleWithOwner["photos"]) ?? [],
    avg_vehicle_rating: count > 0 ? Math.round((sum / count) * 10) / 10 : null,
    review_count: count,
  };
}

export async function getVehicleReviews(vehicleId: string) {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data } = await supabase
    .from("reviews")
    .select(
      `
      *,
      reviewer:public_profiles!reviews_reviewer_id_fkey(full_name, avatar_url)
    `
    )
    .eq("vehicle_id", vehicleId)
    .order("created_at", { ascending: false })
    .limit(10);

  return data ?? [];
}
