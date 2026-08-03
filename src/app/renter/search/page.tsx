"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TopBar, Input, Select, Button } from "@/components/ui";

export default function RenterSearchPage() {
  const router = useRouter();
  const [location, setLocation] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [returnDate, setReturnDate] = useState("");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (location) params.set("location", location);
    if (vehicleType) params.set("type", vehicleType);
    if (pickupDate) params.set("pickup", pickupDate);
    if (returnDate) params.set("return", returnDate);
    router.push(`/renter/search/results?${params.toString()}`);
  }

  return (
    <div className="max-w-[430px] mx-auto pb-24">
      <TopBar title="Find a Ride" />
      <div className="px-4 py-6">
        <form className="space-y-4" onSubmit={handleSearch}>
          <Input
            label="Location"
            placeholder="Where in Siquijor?"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <Select
            label="Vehicle Type"
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
          >
            <option value="">All types</option>
            <option value="scooter">Scooter</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="car">Car</option>
          </Select>
          <Input
            label="Pick-up Date"
            type="date"
            value={pickupDate}
            onChange={(e) => setPickupDate(e.target.value)}
          />
          <Input
            label="Return Date"
            type="date"
            value={returnDate}
            onChange={(e) => setReturnDate(e.target.value)}
          />
          <Button fullWidth type="submit">
            Search Vehicles
          </Button>
        </form>
      </div>
    </div>
  );
}
