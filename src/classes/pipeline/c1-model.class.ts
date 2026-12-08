import {
    Logger,
    Model,
    PairedExperimentOptimiser,
    Organisation,
    RandomStreamFactory,
    ResultDTO,
    SimulationConfig
} from "aethon-arion-pipeline";
import {
    C1ModelIndex,
    C1ModelName,
    C1ModelVersion,
    C1ReportingVariablesIndex
} from "../../constants/c1.model.constants";
import { C1Organisation } from "../core/c1-organisation.class";
import { C1PlanVsActualsReport } from "../analysis/c1-plan-vs-actuals.kpi-factory.class";
import { C1BaseConfigurator } from "./c1-base-configurator.class";
import { C1GradientAscentOptimiser } from "../optimisers/c1-gradient-ascent.optimiser.class";
import { C1ControlExperimentOptimiser } from "../optimisers/c1-control-experiment.optimiser.class";
import { C1Presentation } from "../../constants/c1.presentation.constants";
import {
    C1_MAX_AGENTS,
    C1_ORG_CONFIG_BYTES_PER_AGENT_SQUARED,
    C1_RUN_SECONDS_PER_AGENT_SQUARED,
    c1AgentCount,
    c1ExperimentTypes
} from "../experiments/c1-experiment-types";

export class C1Model extends Model {
    constructor() {
        // this casting is required in order to bypass a compiler error with type checking
        super(C1ModelName, C1ModelIndex, C1ModelVersion);
        this._configurators.push(new C1BaseConfigurator(this));
        this._kpiFactories.push(new C1PlanVsActualsReport(this));
        this._optimisers.push(new C1GradientAscentOptimiser(this));
        this._optimisers.push(new C1ControlExperimentOptimiser(this));
        this._optimisers.push(new PairedExperimentOptimiser(this));
        this._presentation = C1Presentation;
        this._experimentTypes.push(...c1ExperimentTypes());
    }

    estimateAgentCount(data: any): number | null {
        const spans = Number(data?.spans), layers = Number(data?.layers);
        return Number.isInteger(spans) && Number.isInteger(layers) && spans >= 1 && layers >= 1 ? c1AgentCount(spans, layers) : null;
    }

    estimateRunSeconds(agents: number): number | null {
        return C1_RUN_SECONDS_PER_AGENT_SQUARED * agents * agents;
    }

    estimateOrgConfigBytes(agents: number): number | null {
        return C1_ORG_CONFIG_BYTES_PER_AGENT_SQUARED * agents * agents;
    }

    get maxAgents(): number | null {
        return C1_MAX_AGENTS;
    }

    /** With the board control step: compliance, recovery and time to recover (see C1Organisation.controlStepResponse). */
    getMetrics(organisation: Organisation): { [metricId: string]: number } | undefined {
        const response = organisation instanceof C1Organisation ? organisation.controlStepResponse() : undefined;
        return response ? { ...response } : undefined;
    }

    getPerformance(resultDTO: ResultDTO): number | undefined {
        return resultDTO.reporting[C1ReportingVariablesIndex.REVENUE];
    }

    protected _instantiateModelOrgConfig(
        simConfig: SimulationConfig,
        randomStreamFactory: RandomStreamFactory,
        logger: Logger
    ): Organisation {
        return new C1Organisation(simConfig, randomStreamFactory, logger);
    }
}
