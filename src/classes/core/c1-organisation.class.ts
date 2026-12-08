import { Organisation, RandomStreamFactory, Logger, SimulationConfig } from "aethon-arion-pipeline";
import { C1Plant } from "./c1-plant.class";
import { C1Reporting } from "./c1-reporting.class";
import { C1Board } from "./c1-board.class";
import { C1AgentSet } from "./c1-agent-set.class";
import { C1AgentStateIndex, C1PlantStateVariablesIndex, C1ReportingVariablesIndex } from "../../constants/c1.model.constants";

/**
 * Share of ticks the plant works (every agent acting at once: C1's plant is a logical AND, and revenue accrues only
 * in ticks where it works) that counts as recovered after the control step...
 */
export const C1_RECOVERED_ACTION_SHARE = 0.9;
/** ...over this many ticks (one 8-hour day of 300-second ticks): agent states are drawn every tick, so a single tick says little. */
export const C1_RECOVERY_WINDOW_TICKS = 96;

/** P(Action) at or above this counts an agent as in Action (below it: stuck in Self). */
export const C1_AGENT_ACTION_THRESHOLD = 0.5;
/** Ticks in one 8-hour day of 300-second ticks: the "1 day after the switch" snapshot. */
export const C1_DAY_TICKS = 96;
/** Recovery at or above this counts the run as recovered (the `recovered` flag). */
export const C1_RECOVERED_THRESHOLD = 0.5;
/** Probabilities are clamped to [eps, 1 - eps] before taking log-odds. */
const LOGIT_EPS = 1e-9;

/**
 * Agent-level response around the board's plan switch (halfway through the run, with or without the control step;
 * see C1Organisation.agentResponse). An agent's P(Action) is the long-run share of ticks its two-state chain spends in
 * Action: P(Self -> Action) / (P(Self -> Action) + P(Action -> Self)).
 */
export interface C1AgentResponse {
    /** Mean P(Action) across agents at the end of the run. */
    actionShare: number;
    /** Share of agents with P(Action) < 0.5 at the end of the run. */
    stuckShare: number;
    /** Standard deviation of the log-odds of P(Action) across agents at the switch. */
    dispersionAtSwitch: number;
    /** The same, one day (96 ticks) after the switch (at the end if the run is shorter). */
    dispersionDayAfter: number;
    /** The same, at the end of the run. */
    dispersionEnd: number;
    /** Depth of the idle state at the switch: mean log-odds of P(Self) across agents. */
    idleDepth: number;
    /** Share of agents with P(Action) >= 0.5 at some tick after the switch (at the switch included). */
    returnedShare: number;
    /** Median over those agents of the ticks from the switch to that tick, as a share of the ticks after it (1: none). */
    returnTime: number;
}

/** How the organisation responded to the board's control step (see C1Model.getMetrics). */
export interface C1ControlStepResponse {
    /** 1 - revenue before the step / the most possible before it: how fully the idle plan was followed. */
    compliance: number;
    /** Revenue after the step / the most possible after it. */
    recovery: number;
    /**
     * Ticks after the step until the plant works in C1_RECOVERED_ACTION_SHARE of the ticks of a C1_RECOVERY_WINDOW_TICKS
     * window (the start of the first such window), as a share of the ticks after the step (1: never).
     */
    recoveryTime: number;
}

export class C1Organisation extends Organisation {
    // set after super() (fields with initialisers would require a root-level super call)
    private _totalClockTicks!: number;
    private _stepTick!: number | null;
    private _revenueAtStep!: number;
    private _recoveredTick!: number | null;
    private _revenueBeforeThisTick!: number | null;
    private _window!: number[];
    private _switchTick!: number | null;
    private _atSwitch!: number[] | null;
    private _dayAfter!: number[] | null;
    private _returnTicks!: (number | null)[];

    constructor(simConfig: SimulationConfig, randomStreamFactory: RandomStreamFactory, logger: Logger) {
        logger.trace({ sourceObject: "Organisation", message: "Initialising C1 Organisation model" });
        const orgConfig = simConfig.orgConfig;
        if (orgConfig) {
            const clockTicks = (simConfig.days * 8 * 60 * 60) / orgConfig.clockTickSeconds;
            const agentSet = new C1AgentSet(orgConfig, randomStreamFactory.newStream(), logger);
            const plant = new C1Plant(orgConfig, randomStreamFactory.newStream(), logger);
            const reporting = new C1Reporting(orgConfig, logger);
            const board = new C1Board(orgConfig, clockTicks, reporting.getReportingTensor(), logger);
            super(board, agentSet, plant, reporting, logger);
            this._totalClockTicks = clockTicks;
            this._stepTick = null;
            this._revenueAtStep = 0;
            this._recoveredTick = null;
            this._revenueBeforeThisTick = 0;
            this._window = [];
            this._switchTick = null;
            this._atSwitch = null;
            this._dayAfter = null;
            this._returnTicks = [];
            this._log("C1 Organisation model initialised");
        } else {
            throw new Error("No OrgConfig found for SimulationConfig");
        }
    }

    /** Steps the organisation and, with a control step, records the step tick, the revenue then and the recovery tick. */
    transitionState(): Organisation {
        const board = this.board as C1Board;
        const before = board.stepExecuted;
        super.transitionState();
        this._trackAgents(!before && board.stepExecuted);
        if (!board.hasControlStep) return this;
        const reporting = this.reporting.getReportingTensor();
        if (!before && board.stepExecuted) {
            // the plan switched during this tick, before the agents acted on it: revenue up to the previous tick
            this._stepTick = this.getClockTick() - 1;
            this._revenueAtStep = this._revenueBeforeThisTick ?? 0;
        }
        if (this._stepTick !== null && this._recoveredTick === null) {
            const working = this.plant.getStateTensor()[C1PlantStateVariablesIndex.ACTION] === 1 ? 1 : 0;
            this._window.push(working);
            if (this._window.length > C1_RECOVERY_WINDOW_TICKS) this._window.shift();
            if (this._window.length === C1_RECOVERY_WINDOW_TICKS && this._window.reduce((a, b) => a + b, 0) / C1_RECOVERY_WINDOW_TICKS >= C1_RECOVERED_ACTION_SHARE) {
                this._recoveredTick = this.getClockTick() - C1_RECOVERY_WINDOW_TICKS + 1;
            }
        }
        this._revenueBeforeThisTick = reporting[C1ReportingVariablesIndex.REVENUE];
        return this;
    }

    /** The response to the control step, or undefined without one (or before it happened). */
    controlStepResponse(): C1ControlStepResponse | undefined {
        if (!(this.board as C1Board).hasControlStep || this._stepTick === null) return undefined;
        const reporting = this.reporting.getReportingTensor();
        const perTick = reporting[C1ReportingVariablesIndex.HEADCOUNT] * reporting[C1ReportingVariablesIndex.UNIT_PRICE];
        const ticksBefore = this._stepTick;
        const ticksAfter = Math.max(0, this.getClockTick() - this._stepTick);
        const revenue = reporting[C1ReportingVariablesIndex.REVENUE];
        const clamp = (v: number) => Math.min(1, Math.max(0, v));
        return {
            compliance: perTick > 0 && ticksBefore > 0 ? clamp(1 - this._revenueAtStep / (perTick * ticksBefore)) : 1,
            recovery: perTick > 0 && ticksAfter > 0 ? Math.max(0, (revenue - this._revenueAtStep) / (perTick * ticksAfter)) : 0,
            recoveryTime: ticksAfter > 0 ? clamp(((this._recoveredTick ?? this.getClockTick()) - this._stepTick) / ticksAfter) : 1
        };
    }

    /** P(Action) of each agent: the stationary Action share of its two-state transition matrix. */
    agentActionProbabilities(): number[] {
        const p = this.agentSet.getTensors().priorityTensor;
        const A = C1AgentStateIndex.ACTION;
        const S = C1AgentStateIndex.SELF;
        return p.map((row) => {
            const up = row[S][A];
            const down = row[A][S];
            return up + down > 0 ? up / (up + down) : 0.5;
        });
    }

    /** The agent-level response around the plan switch, or undefined before it happened. */
    agentResponse(): C1AgentResponse | undefined {
        if (this._switchTick === null || !this._atSwitch) return undefined;
        const end = this.agentActionProbabilities();
        const n = end.length;
        const ticksAfter = Math.max(0, this.getClockTick() - this._switchTick);
        const returned = this._returnTicks.filter((t): t is number => t !== null).map((t) => t - this._switchTick!);
        return {
            actionShare: mean(end),
            stuckShare: end.filter((p) => p < C1_AGENT_ACTION_THRESHOLD).length / n,
            dispersionAtSwitch: sd(this._atSwitch.map(logit)),
            dispersionDayAfter: sd((this._dayAfter ?? end).map(logit)),
            dispersionEnd: sd(end.map(logit)),
            idleDepth: mean(this._atSwitch.map((p) => logit(1 - p))),
            returnedShare: returned.length / n,
            returnTime: returned.length > 0 && ticksAfter > 0 ? Math.min(1, median(returned) / ticksAfter) : 1
        };
    }

    /** Snapshots P(Action) at the switch and a day after it, and records each agent's first tick back in Action. */
    private _trackAgents(switchedNow: boolean): void {
        if (switchedNow) {
            // the plan switched during this tick, before the agents acted on it
            this._switchTick = this.getClockTick() - 1;
        }
        if (this._switchTick === null) return;
        const tick = this.getClockTick();
        const needReturns = this._returnTicks.length === 0 || this._returnTicks.some((t) => t === null);
        const needDay = this._dayAfter === null && tick - this._switchTick >= C1_DAY_TICKS;
        if (!switchedNow && !needReturns && !needDay) return;
        const probabilities = this.agentActionProbabilities();
        if (switchedNow) {
            this._atSwitch = probabilities;
            this._returnTicks = probabilities.map(() => null);
        }
        if (needDay) this._dayAfter = probabilities;
        probabilities.forEach((p, i) => {
            if (this._returnTicks[i] === null && p >= C1_AGENT_ACTION_THRESHOLD) this._returnTicks[i] = switchedNow ? this._switchTick! : tick;
        });
    }

    /** Total ticks of the run. */
    get totalClockTicks(): number {
        return this._totalClockTicks;
    }
}

const mean = (v: number[]): number => (v.length > 0 ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const sd = (v: number[]): number => {
    const m = mean(v);
    return v.length > 0 ? Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length) : 0;
};
const median = (v: number[]): number => {
    const s = [...v].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const logit = (p: number): number => {
    const q = Math.min(1 - LOGIT_EPS, Math.max(LOGIT_EPS, p));
    return Math.log(q / (1 - q));
};
