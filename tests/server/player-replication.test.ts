import { describe, expect, it } from 'vitest';
import { parseClientMessage } from '../../shared/protocol';
import { PlayerStreamDecoder } from '../../shared/playerStream';
import { replicatePlayers } from '../../server/playerReplication';
import { DEFAULT_PLAYER_APPEARANCE } from '../../src/player/appearance/PlayerAppearance';

function actor(id: string, x: number, stream = true) {
  const packets: any[] = [];
  const position = { x, y: 80, z: 0 };
  const fields: any = {
    id, name: id, health: 20, movementEpoch: 0, gamemode: 'survival', yaw: 0, pitch: 0,
    vx: 0, vy: 0, vz: 0, onGround: true, sneaking: false, sprinting: false, selectedSlot: 0,
    ackCommandSeq: 13, session: {tokenFp: id}, hunger: 16, netTiming: {}, appliedTicks: [{}],
    queueSkippedRanges: [{fromCommandSeq: 1, toCommandSeq: 2}],
    queueSkippedOverflow: {fromCommandSeq: 7, toCommandSeq: 9},
  };
  return {
    id, packets, fields, controller: {position}, dimension: 'overworld', viewRadius: 1,
    appearance: DEFAULT_PLAYER_APPEARANCE, gamemode: 'survival',
    snapshot: () => ({...fields, ...position}),
    commandQueue: {clearNotifiedSkips() {}},
    sink: {stateStream: stream ? 1 : undefined, sendEncoded(s: string) {packets.push(JSON.parse(s));}},
  };
}
function flush(tick: number, ...players: any[]) {
  replicatePlayers(players, {type: 'player_state', tick, physicsTicks: 1});
}

describe('protocol 5, simulation 2 player replication', () => {
  it('only negotiates after the existing compatibility check', () => {
    const join = {type:'join', protocol:5, simulationRevision:2, buildId:'test', stateStream:1};
    expect(parseClientMessage(join)).toMatchObject(join);
    for (const bad of [{protocol:4}, {simulationRevision:1}, {simulationRevision:undefined}]) {
      expect(parseClientMessage({...join,...bad})).toEqual({error:'incompatible_build'});
    }
    expect(parseClientMessage({...join, stateStream:2})).not.toHaveProperty('stateStream');
  });

  it('keeps skip history, diagnostics and timing private on both paths', () => {
    const a=actor('a',0), b=actor('b',1,false);
    flush(1,a,b);
    for (const [id, frame] of [['a',new PlayerStreamDecoder().decode(a.packets[0])],['b',b.packets[0]]] as const) {
      expect(frame.players.find((p: any)=>p.id===id)).toMatchObject({session:{tokenFp:id},ackCommandSeq:13,
        queueSkippedOverflow:{toCommandSeq:9}});
      const other = frame.players.find((p: any)=>p.id!==id);
      for(const field of ['session','hunger','netTiming','ackCommandSeq','appliedTicks','queueSkippedRanges','queueSkippedOverflow']){
        expect(other).not.toHaveProperty(field);
      }
    }
  });

  it('handles boundary hysteresis, re-entry, spectators and dimension changes', () => {
    const a=actor('a',-1), b=actor('b',63), d=new PlayerStreamDecoder();
    const seen=(tick:number)=>{flush(tick,a,b);return d.decode(a.packets.pop())!.players[1];};
    expect(seen(1)?.id).toBe('b');
    b.controller.position.x=75;
    expect(seen(2)?.id).toBe('b');
    b.controller.position.x=80;
    expect(seen(3)).toBeUndefined();
    b.controller.position.x=70;
    expect(seen(4)).toBeUndefined();
    b.controller.position.x=1;
    expect(seen(5)?.appearance).toBeDefined();
    b.gamemode='spectator';
    expect(seen(6)).toBeUndefined();
    b.gamemode='survival'; b.dimension='nether';
    expect(seen(7)).toBeUndefined();
    b.dimension='overworld'; b.fields.invisible=true;
    expect(seen(8)?.invisible).toBe(true);
  });

  it('does not accumulate error, mutate old frames, or accept a stale baseline', () => {
    const a=actor('a',0), b=actor('b',1), d=new PlayerStreamDecoder();
    b.fields.ridingEntityId='cart';
    flush(1,a,b);
    const first=d.decode(a.packets.pop())!;
    delete b.fields.ridingEntityId;
    Object.assign(b.fields,{presentation:{hurtSeq:2,swingSeq:3},movementEpoch:7,meleeKnockback:true,dead:true});
    b.controller.position.x=Math.PI;
    flush(2,a,b);
    const second=a.packets.pop();
    const pose=d.decode(second)!.players[1]!;
    expect(pose).toMatchObject({x:Math.PI,dead:true,meleeKnockback:true,movementEpoch:7,presentation:{hurtSeq:2,swingSeq:3}});
    expect(pose).not.toHaveProperty('ridingEntityId');
    expect(first.players[1]?.ridingEntityId).toBe('cart');
    expect(d.decode(second)).toBeUndefined();
    flush(3,a,b);flush(4,a,b);
    expect(d.decode(a.packets.pop())).toBeUndefined();
    const fresh=new PlayerStreamDecoder();
    for(let i=5;i<=45;i++)flush(i,a,b);
    const frame=a.packets.find(p=>p.tick>=5&&p.base===null);
    expect(fresh.decode(frame)?.players[1]).toEqual(pose);
    expect(d.decode(frame)?.players[1]).toEqual(pose);
  });
});
