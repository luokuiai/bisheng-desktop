"use client";

import { AgentAvatar } from "@/components/application/agent-avatar/agent-avatar";
import { INITIAL_AGENTS } from "@/components/application/multi-agent-chat/data";

const orangeActor = { agent: INITIAL_AGENTS[1], size: 90, position: { insetInlineStart: "6%", bottom: "18%" } };
const avatars = [
  orangeActor,
  { agent: INITIAL_AGENTS[3], size: 154, position: { insetInlineStart: "28%", top: "16%" } },
  { agent: INITIAL_AGENTS[2], size: 109, position: { insetInlineEnd: "5%", bottom: "13%" } },
] as const;

const botPrimary = INITIAL_AGENTS[3];
const botCompanion = INITIAL_AGENTS[2];

/** Living Bot rail glyph: two demo characters with a springy companion badge. */
export function MultiAgentNavIcon() {
  return (
    <span aria-hidden="true" className="dshWorkspaceMultiAgentIcon">
      <span className="dshWorkspaceBotRailPrimary">
        <AgentAvatar config={botPrimary.avatar} size={22} />
      </span>
      <span className="dshWorkspaceBotRailCompanion">
        <AgentAvatar config={botCompanion.avatar} size={13} />
      </span>
    </span>
  );
}

export function HeroAgents() {
  return (
    <span aria-hidden="true" className="dshWorkspaceHeroAgents" data-variant="standalone">
      <span className="dshWorkspaceHeroOrbit" />
      <span className="dshWorkspaceHeroStars"><i /><i /><i /></span>
      {avatars.map(({ agent, size, position }) => (
        <span key={agent.id} className="dshWorkspaceHeroActor" style={{ ...position, width: `calc(${size} * var(--dsh-hero-unit))` }}>
          <AgentAvatar config={agent.avatar} size={size} />
        </span>
      ))}
    </span>
  );
}
