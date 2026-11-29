(function(){
  const storageKey = "dentaLabActiveSimulationAttempt";
  let activeAttemptId = null;
  let activeAttemptSimulationKey = null;
  let activeSimulationKey = null;
  let attemptPromise = null;
  let authenticationMissing = false;
  let eventQueue = Promise.resolve();

  function readStoredAttempt(simulationKey){
    try{
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      return saved && saved.simulationKey === simulationKey && typeof saved.id === "string"
        ? saved.id
        : null;
    }catch(error){
      console.error("Unable to read the active simulation attempt:", error);
      return null;
    }
  }

  function saveAttempt(simulationKey, attemptId){
    activeSimulationKey = simulationKey;
    activeAttemptSimulationKey = simulationKey;
    activeAttemptId = attemptId;
    try{
      sessionStorage.setItem(storageKey, JSON.stringify({simulationKey, id: attemptId}));
    }catch(error){
      console.error("Unable to save the active simulation attempt:", error);
    }
  }

  async function createAttempt(simulationKey){
    if(authenticationMissing) return null;

    const response = await fetch(`/api/student/simulations/${encodeURIComponent(simulationKey)}/attempts`, {
      method: "POST",
      credentials: "same-origin",
      headers: {"Content-Type": "application/json"},
      body: "{}"
    });
    if(response.status === 401 || response.status === 403){
      authenticationMissing = true;
      return null;
    }

    const result = await response.json();
    if(!response.ok){
      throw new Error(result.error || "Unable to start simulation tracking.");
    }
    if(!result.attempt || typeof result.attempt.id !== "string"){
      throw new Error("The server returned an invalid simulation attempt.");
    }

    saveAttempt(simulationKey, result.attempt.id);
    return activeAttemptId;
  }

  function ensureAttempt(simulationKey, forceNew){
    if(activeAttemptSimulationKey && activeAttemptSimulationKey !== simulationKey){
      activeAttemptId = null;
      activeAttemptSimulationKey = null;
      attemptPromise = null;
    }
    activeSimulationKey = simulationKey;
    if(forceNew){
      activeAttemptId = null;
      activeAttemptSimulationKey = null;
      attemptPromise = null;
      authenticationMissing = false;
      try{
        sessionStorage.removeItem(storageKey);
      }catch(error){
        console.error("Unable to clear the previous simulation attempt:", error);
      }
    }

    if(activeAttemptId && activeAttemptSimulationKey === simulationKey){
      activeSimulationKey = simulationKey;
      return Promise.resolve(activeAttemptId);
    }

    const storedAttemptId = readStoredAttempt(simulationKey);
    if(storedAttemptId){
      saveAttempt(simulationKey, storedAttemptId);
      return Promise.resolve(storedAttemptId);
    }

    if(!attemptPromise){
      attemptPromise = createAttempt(simulationKey).catch((error) => {
        console.error("Simulation tracking could not start:", error);
        return null;
      });
    }
    return attemptPromise;
  }

  function record(eventType, stepId, data){
    eventQueue = eventQueue.then(async () => {
      const simulationKey = activeSimulationKey || "root-canal-treatment";
      const attemptId = await ensureAttempt(simulationKey, false);
      if(!attemptId) return;

      const response = await fetch(`/api/student/simulations/attempts/${encodeURIComponent(attemptId)}/events`, {
        method: "POST",
        credentials: "same-origin",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({eventType, stepId, data: data || {}})
      });
      if(response.status === 401 || response.status === 403){
        authenticationMissing = true;
        return;
      }

      const result = await response.json();
      if(!response.ok){
        throw new Error(result.error || "Unable to save simulation progress.");
      }
    }).catch((error) => {
      console.error("Simulation progress could not be saved:", error);
    });
    return eventQueue;
  }

  window.DentaLabTracking = {
    begin(simulationKey){
      return ensureAttempt(simulationKey, true);
    },
    resumeOrBegin(simulationKey){
      return ensureAttempt(simulationKey, false);
    },
    record,
    complete(data){
      return record("completed", null, data).then(() => {
        activeAttemptId = null;
        activeAttemptSimulationKey = null;
        attemptPromise = null;
        try{
          sessionStorage.removeItem(storageKey);
        }catch(error){
          console.error("Unable to clear the completed simulation attempt:", error);
        }
      });
    }
  };
})();
