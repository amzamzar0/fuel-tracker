import { IconCar } from '../../app/icons';
import { vehicleColour } from '../../domain/vehicles';
import type { Vehicle } from '../../domain/types';

/** A round coloured badge with a car, like a profile picture for each vehicle. */
export function VehicleAvatar(props: { vehicle: Pick<Vehicle, 'id' | 'colour'>; size?: number }) {
  const size = props.size ?? 36;
  return (
    <span class="vehicle-avatar" style={{ width: `${size}px`, height: `${size}px`, background: vehicleColour(props.vehicle) }} aria-hidden="true">
      <IconCar />
    </span>
  );
}
