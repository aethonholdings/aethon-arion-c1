// MODEL -----------
export { C1 } from "./constants/c1.model.constants";
export {
    C1ModelName,
    C1ModelVersion,
    C1MatrixInitTypes,
    C1GraphTypes,
    C1OptimiserNames,
    C1ConfiguratorNames
} from "./constants/c1.model.constants";

// interfaces
export * from "./interfaces/c1.interfaces";
export { C1BaseConfiguratorDefaultData, c1DefaultConfiguratorParamData } from "./constants/c1.defaults.constants";
export { C1Presentation } from "./constants/c1.presentation.constants";

// optimisers
export {
    C1ControlExperimentOptimiser,
    C1ControlExperimentParameters,
    C1ControlExperimentData,
    C1ControlExperimentResult,
    C1ControlExperimentOutput,
    C1_CONTROL_EXPERIMENT_MAX_ORG_CONFIGS
} from "./classes/optimisers/c1-control-experiment.optimiser.class";

// paired difference of two design points' results (common random numbers), as the gradient ascent uses it
export { pairedDifference, C1_GAIN_IDS, C1GradientAscentOptimiser } from "./classes/optimisers/c1-gradient-ascent.optimiser.class";

export * from "./classes/experiments/c1-experiment-types";
