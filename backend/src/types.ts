export type Actor = {
  id: string;
};

export type AppEnv = {
  Variables: {
    requestId: string;
    actor: Actor;
  };
};
