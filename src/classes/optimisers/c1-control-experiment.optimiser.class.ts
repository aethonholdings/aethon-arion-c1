import { PairedExperimentData, PairedExperimentOptimiser, PairedExperimentOutput, PairedExperimentParameters, PairedExperimentResult, PAIRED_EXPERIMENT_MAX_ORG_CONFIGS } from "aethon-arion-pipeline";
import { C1OptimiserNames } from "../../constants/c1.model.constants";
import { C1ConfiguratorParamData } from "../../interfaces/c1.interfaces";
import { C1Model } from "../pipeline/c1-model.class";

/** The board control step intervention (see C1Presentation.interventions). */
export const C1_CONTROL_STEP_INTERVENTION = "board.controlStep";

/** Parameters of a control experiment: one configuration, run with and without the board's control step. */
export interface C1ControlExperimentParameters extends PairedExperimentParameters {
    config: Partial<C1ConfiguratorParamData>;
}
export type C1ControlExperimentOutput = PairedExperimentOutput;
export type C1ControlExperimentResult = PairedExperimentResult;
export type C1ControlExperimentData = PairedExperimentData;
export const C1_CONTROL_EXPERIMENT_MAX_ORG_CONFIGS = PAIRED_EXPERIMENT_MAX_ORG_CONFIGS;

/**
 * Control experiment (kept for the SimSets created with it): the pipeline's paired experiment with the board control
 * step as its fixed intervention. New experiments use the paired experiment with any of the model's interventions.
 */
export class C1ControlExperimentOptimiser extends PairedExperimentOptimiser {
    constructor(model: C1Model) {
        super(model, C1OptimiserNames.CONTROL_EXPERIMENT);
    }

    protected defaultIntervention(): string {
        return C1_CONTROL_STEP_INTERVENTION;
    }
}
