import { ModelPresentation } from "aethon-arion-pipeline";

/**
 * How C1's configurator parameters and performance are shown in the analyst's summary views (labels, units,
 * formats, grouping). Every id of the C1 parameter space has an entry.
 */
export const C1Presentation: ModelPresentation = {
    modelName: "C1",
    performanceLabel: "Operating profit",
    parameters: [
        { id: "spans", label: "Span of control", description: "Direct reports per manager", format: "integer", group: "Structure" },
        { id: "layers", label: "Layers", description: "Levels of the org chart", format: "integer", group: "Structure" },
        {
            id: "graph",
            label: "Org graph",
            format: "text",
            group: "Structure",
            values: { "top-down": "Top-down tree", teams: "Interconnected teams" }
        },
        { id: "gains.influence", label: "Influence gain", description: "Strength of peer influence", unit: "per s", format: "scientific", group: "Gains" },
        { id: "gains.judgment", label: "Judgment gain", description: "Strength of an agent's own judgment", unit: "per s", format: "scientific", group: "Gains" },
        { id: "gains.incentive", label: "Incentive gain", description: "Strength of the response to incentives", unit: "per s", format: "scientific", group: "Gains" },
        {
            id: "matrixInit.influence",
            label: "Influence initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        {
            id: "matrixInit.judgment",
            label: "Judgment initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        {
            id: "matrixInit.incentive",
            label: "Incentive initialisation",
            format: "text",
            group: "Initialisation",
            values: { random: "Random", purposeful: "Purposeful", hybrid: "Hybrid" }
        },
        { id: "hybridNoise", label: "Hybrid noise", description: "Noise added to a hybrid kernel, as a share of the gain", format: "percent", group: "Initialisation" },
        {
            id: "influenceNormalisation",
            label: "Influence normalisation",
            format: "text",
            group: "Initialisation",
            values: { edge: "Per connection", degree: "Per agent" }
        },
        {
            id: "influenceSigns",
            label: "Influence signs",
            format: "text",
            group: "Initialisation",
            values: { attractive: "Attractive only", uniform: "Attractive and repulsive" }
        },
        { id: "repulsiveFraction", label: "Repulsive share", description: "Share of influence edges that repel", format: "percent", group: "Initialisation" },
        { id: "actionStateProbability", label: "Action state probability", format: "percent", group: "Behaviour" },
        { id: "board.controlStep", label: "Board control step", description: "The board resets targets halfway through", format: "boolean", group: "Board" },
        { id: "reporting.unitPayroll", label: "Unit payroll", format: "decimal", group: "Reporting" },
        { id: "reporting.unitPrice", label: "Unit price", format: "decimal", group: "Reporting" }
    ]
};
