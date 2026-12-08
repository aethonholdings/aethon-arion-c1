import { ModelPresentation } from "aethon-arion-pipeline";

/**
 * How C1's configurator parameters and performance are shown in the analyst's summary views (labels, units,
 * formats, grouping). Every id of the C1 parameter space has an entry.
 */
export const C1Presentation: ModelPresentation = {
    modelName: "C1",
    performanceLabel: "Revenue",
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
        { id: "gains.influence", label: "Influence gain", description: "Strength of peer influence", unit: "per s", format: "scientific", group: "Gains", range: { min: 0.000003, max: 0.0001, derivativeStepSize: 0.000003 } },
        { id: "gains.judgment", label: "Judgment gain", description: "Strength of an agent's own judgment", unit: "per s", format: "scientific", group: "Gains", range: { min: 0, max: 0.0001, derivativeStepSize: 0.000003 } },
        { id: "gains.incentive", label: "Incentive gain", description: "Strength of the response to incentives", unit: "per s", format: "scientific", group: "Gains", range: { min: 0.000001, max: 0.001, derivativeStepSize: 0.000001 } },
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
    ],
    // revenue is unit price x agents in the action state per tick: at most every agent, every tick (8-hour days)
    performanceCeiling: ({ data, agentCount, days, clockTickSeconds }) => {
        const unitPrice = Number(data?.reporting?.unitPrice ?? 1);
        if (!(agentCount > 0) || !(days > 0) || !(clockTickSeconds > 0)) return null;
        return agentCount * unitPrice * ((days * 8 * 60 * 60) / clockTickSeconds);
    },
    interventions: [
        {
            id: "board.controlStep",
            label: "Board control step",
            description: "The board's plan is idle (no revenue) for the first half of the run and the full plan after it",
            control: { "board.controlStep": false },
            treatment: { "board.controlStep": true }
        }
    ],
    metrics: [
        {
            id: "compliance",
            label: "Compliance",
            description: "With the board control step: share of the idle half's capacity left unused, as the plan asks",
            share: true
        },
        {
            id: "recovery",
            label: "Recovery",
            description: "With the board control step: revenue after the plan switch as a share of the most possible",
            share: true,
            threshold: { value: 0.5, label: "Recovered share" }
        },
        {
            id: "recoveryTime",
            label: "Time to recover",
            description: "With the board control step: share of the second half until the organisation works (all agents acting) in 90% of a day's ticks (1: never)",
            share: true
        },
        {
            id: "recovered",
            label: "Recovered",
            description: "With the board control step: 1 if recovery is at least 50%; its mean is the share of runs that recovered",
            share: true
        },
        {
            id: "reachedRecovery",
            label: "Reached recovery",
            description: "With the board control step: 1 if the organisation reached the recovery window; 0 marks a censored time to recover",
            share: true
        },
        {
            id: "actionShare",
            label: "Agents in Action",
            description: "Mean P(Action) across agents at the end of the run (an agent's long-run share of ticks in Action)",
            share: true,
            threshold: { value: 0.5, label: "Agents mostly in Action" }
        },
        {
            id: "stuckShare",
            label: "Agents stuck",
            description: "Share of agents with P(Action) below 50% at the end of the run",
            share: true
        },
        {
            id: "dispersionAtSwitch",
            label: "Disagreement at switch",
            description: "Standard deviation of the log-odds of P(Action) across agents when the board's plan switches (halfway)"
        },
        {
            id: "dispersionDayAfter",
            label: "Disagreement a day after",
            description: "Standard deviation of the log-odds of P(Action) across agents one day after the switch"
        },
        {
            id: "dispersionEnd",
            label: "Disagreement at end",
            description: "Standard deviation of the log-odds of P(Action) across agents at the end of the run"
        },
        {
            id: "idleDepth",
            label: "Idle depth at switch",
            description: "Mean log-odds of P(Self) across agents when the plan switches: how deep agents are in the idle state"
        },
        {
            id: "returnedShare",
            label: "Agents returned",
            description: "Share of agents whose P(Action) reached 50% at some point after the switch",
            share: true
        },
        {
            id: "returnTime",
            label: "Agent return time",
            description: "Median ticks from the switch until a returned agent's P(Action) reached 50%, as a share of the second half (1: none)",
            share: true
        }
    ],
    regressors: [
        // agents follow from spans and layers, and the judgment gain from the ratio and the incentive gain: shown on
        // their own, left out of the default multi-variable model
        { id: "agents", label: "Agents", transform: "log10", defaultInModel: false, value: (_data: any, agentCount: number) => agentCount },
        { id: "spans", label: "Span of control", transform: "linear" },
        { id: "layers", label: "Layers", transform: "linear" },
        { id: "gains.influence", label: "Influence gain", transform: "log10" },
        { id: "gains.judgment", label: "Judgment gain", transform: "log10", defaultInModel: false },
        { id: "gains.incentive", label: "Incentive gain", transform: "log10" },
        {
            id: "judgmentIncentiveRatio",
            label: "Judgment ÷ incentive gain",
            description: "How strong an agent's own judgment is against its incentive",
            transform: "log10",
            value: (data: any) => Number(data?.gains?.judgment) / Number(data?.gains?.incentive)
        },
        { id: "actionStateProbability", label: "Action state probability", transform: "linear" },
        { id: "graph", label: "Graph", transform: "categorical" },
        { id: "matrixInit.influence", label: "Influence matrix", transform: "categorical" },
        { id: "matrixInit.judgment", label: "Judgment matrix", transform: "categorical" },
        { id: "matrixInit.incentive", label: "Incentive matrix", transform: "categorical" },
        { id: "board.controlStep", label: "Board control step", transform: "categorical" }
    ]
};
