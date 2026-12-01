import { cloneElement, createContext, useCallback, useContext, useMemo, useState } from "react";

const AgentFold = createContext({});
const RunCall = createContext(null);
export const useAgentFold = () => useContext(AgentFold);
export const useRunCall = () => useContext(RunCall);

// The two-column frame owns the default fold and the answer hand-off. Its children are never remounted.
export default function AgentRunLayout({ agent, evidence, folded, onFold, onAnswer }) {
  const [answerRequest, setAnswerRequest] = useState(0);
  const [call, setCall] = useState(null);
  const requestAnswer = useCallback(() => { setAnswerRequest((value) => value + 1); }, []);
  const value = useMemo(() => ({ folded, onFold, onAnswer: requestAnswer, defaultFolded: true }), [folded, onFold, requestAnswer]);
  const callChange = useCallback((next) => setCall(next), []);
  return (
    <AgentFold.Provider value={value}>
      <RunCall.Provider value={call}>
        <div className="work" data-testid="agent-run">
          {agent ? cloneElement(agent, {
            folded: folded ?? agent.props.folded,
            onFold: onFold ?? agent.props.onFold,
            onAnswer: onAnswer ?? agent.props.onAnswer,
            answerRequest,
          }) : agent}
          {evidence ? cloneElement(evidence, { onCallChange: callChange }) : evidence}
        </div>
      </RunCall.Provider>
    </AgentFold.Provider>
  );
}
