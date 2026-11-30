import { configureStore, createSlice } from "@reduxjs/toolkit";

const session = createSlice({
  name: "session",
  initialState: { user: null, ready: false },
  reducers: {
    setUser: (state, action) => {
      state.user = action.payload;
      state.ready = true;
    },
  },
});
export const { setUser } = session.actions;
export const store = configureStore({ reducer: { session: session.reducer } });
