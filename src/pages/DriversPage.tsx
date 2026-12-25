import { LayoutGroup } from 'motion/react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { DriverStanding } from '@shared/schemas';
import { SEASON, useCalendar, useDriverStandings, useSeasonResults } from '@/api/hooks';
import { ChampionBannerScene } from '@/components/drivers/ChampionBannerScene';
import { ClimbRaceScene } from '@/components/drivers/ClimbRaceScene';
import { DriverGridScene } from '@/components/drivers/DriverGridScene';
import { DriverProfileModal } from '@/components/drivers/DriverProfileModal';
import { HeadToHeadScene } from '@/components/drivers/HeadToHeadScene';
import { StandingsTableScene } from '@/components/drivers/StandingsTableScene';
import { WalkoutScene } from '@/components/drivers/WalkoutScene';
import { ActionButton, LoadingBlock, Panel, StateBlock } from '@/components/ui/kit';

export function DriversPage() {
  const [searchParams] = useSearchParams();
  const compareParam = searchParams.get('compare');
  const drivers = useDriverStandings(SEASON);
  const calendar = useCalendar(SEASON);
  const seasonResults = useSeasonResults(SEASON);

  const standings = drivers.data?.standings ?? [];
  const rounds = calendar.data?.rounds ?? [];
  const leaderPoints = standings[0]?.points ?? 1;

  const [selectedProfile, setSelectedProfile] = useState<DriverStanding | null>(null);

  return (
    <LayoutGroup>
      <div className="min-h-screen bg-[#04060E] pb-20 text-chalk">
        {/* Scene 1 — Walkout & 3D Helmet Monolith Setpiece */}
        <WalkoutScene
          standings={standings}
          round={drivers.data?.round}
          onSelectProfile={setSelectedProfile}
        />

        {drivers.isLoading ? (
          <div className="shell py-16">
            <LoadingBlock label="Loading championship standings" rows={8} />
          </div>
        ) : null}

        {drivers.isError ? (
          <div className="shell py-16">
            <Panel>
              <StateBlock
                tone="error"
                title="Standings unavailable"
                message="The API could not reach the championship service."
                action={<ActionButton onClick={() => void drivers.refetch()}>Retry</ActionButton>}
              />
            </Panel>
          </div>
        ) : null}

        {standings.length > 0 ? (
          <>
            {/* Scene 2 — The Champion */}
            <ChampionBannerScene standings={standings} />

            {/* Scene 3 — The Climb (Bar Race + Line Chart Toggle) */}
            <ClimbRaceScene
              standings={standings}
              rounds={rounds}
              onSelectDriver={setSelectedProfile}
            />

            {/* Scene 4 — Head to Head */}
            <HeadToHeadScene standings={standings} initialDriverId={compareParam} />

            {/* Scene 5 — Driver Grid (3D Tilt Cards + Fluid Profile Expand) */}
            <DriverGridScene
              standings={standings}
              maxPoints={leaderPoints}
              onSelectDriver={setSelectedProfile}
            />

            {/* Scene 6 — Full Standings (Gliding Sortable Table + Shared-Scale Sparklines) */}
            <StandingsTableScene
              standings={standings}
              maxPoints={leaderPoints}
              round={drivers.data?.round}
              onSelectDriver={setSelectedProfile}
            />
          </>
        ) : null}

        {/* Shared-Element Expanded Driver Profile */}
        <DriverProfileModal
          standing={selectedProfile}
          maxPoints={leaderPoints}
          seasonResults={seasonResults.data?.rounds}
          onClose={() => setSelectedProfile(null)}
        />
      </div>
    </LayoutGroup>
  );
}
