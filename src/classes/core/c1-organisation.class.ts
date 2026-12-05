import { Organisation, RandomStreamFactory, Logger, SimulationConfig } from "aethon-arion-pipeline";
import { C1Plant } from "./c1-plant.class";
import { C1Reporting } from "./c1-reporting.class";
import { C1Board } from "./c1-board.class";
import { C1AgentSet } from "./c1-agent-set.class";
import { C1PlantStateVariablesIndex, C1ReportingVariablesIndex } from "../../constants/c1.model.constants";

/**
 * Share of ticks the plant works (every agent acting at once: C1's plant is a logical AND, and revenue accrues only
 * in ticks where it works) that counts as recovered after the control step...
 */
export const C1_RECOVERED_ACTION_SHARE = 0.9;
/** ...over this many ticks (one 8-hour day of 300-second ticks): agent states are drawn every tick, so a single tick says little. */
export const C1_RECOVERY_WINDOW_TICKS = 96;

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

    /** Total ticks of the run. */
    get totalClockTicks(): number {
        return this._totalClockTicks;
    }
}
