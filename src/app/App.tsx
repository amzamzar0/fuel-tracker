import { useRoute, type RouteId } from './router';
import { TabBar } from './TabBar';
import { DashboardScreen } from '../features/dashboard/DashboardScreen';
import { FuelScreen } from '../features/fuel/FuelScreen';
import { StatsScreen } from '../features/stats/StatsScreen';
import { VehicleScreen } from '../features/vehicles/VehicleScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { ReceiptsScreen } from '../features/receipts/ReceiptsScreen';

const SCREENS: Record<RouteId, () => preact.JSX.Element> = {
  dashboard: DashboardScreen,
  fuel: FuelScreen,
  stats: StatsScreen,
  vehicle: VehicleScreen,
  settings: SettingsScreen,
  receipts: ReceiptsScreen,
};

export function App() {
  const tab = useRoute();
  const Screen = SCREENS[tab];
  return (
    <div class="app">
      <main>
        <Screen />
      </main>
      <TabBar current={tab} />
    </div>
  );
}
