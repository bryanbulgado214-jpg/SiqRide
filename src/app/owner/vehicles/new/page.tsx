import { TopBar } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { getOwnerVehicle } from "@/lib/data/owner";
import { VehicleForm } from "./vehicle-form";

// ?copy=<vehicle id> prefills the details of one of the owner's vehicles, for
// fleets with several of the same model. Plate, photos and papers are per vehicle.
export default async function NewVehiclePage({ searchParams }: { searchParams: Promise<{ copy?: string }> }) {
  const { copy } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const source = copy ? await getOwnerVehicle(copy) : null;

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title={source ? "Add another vehicle" : "Add Vehicle"} back />
      <div className="px-4 py-6">
        {source && (
          <p className="text-xs text-muted bg-sand rounded-xl px-3 py-2 mb-5">
            Copied from your {source.make} {source.model} ({source.plate_number}). Add this vehicle&apos;s own plate,
            photos and papers.
          </p>
        )}
        <VehicleForm
          userId={user?.id ?? ""}
          defaults={
            source
              ? {
                  type: source.type,
                  make: source.make,
                  model: source.model,
                  year: String(source.year),
                  dailyRate: String(source.daily_rate),
                  town: source.town ?? "",
                  location: source.location,
                  description: source.description ?? "",
                }
              : null
          }
        />
      </div>
    </div>
  );
}
