import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector, type TypedUseSelectorHook } from 'react-redux';
import { aurxApi } from './api/aurxApi';
import { authReducer } from './slices/authSlice';
import { captureReducer } from './slices/captureSlice';
import { chatReducer } from './slices/chatSlice';
import { syncReducer } from './slices/syncSlice';

const rootReducer = combineReducers({
  auth: authReducer,
  capture: captureReducer,
  chat: chatReducer,
  sync: syncReducer,
  [aurxApi.reducerPath]: aurxApi.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

export function createAppStore(preloadedState?: Partial<RootState>) {
  return configureStore({
    reducer: rootReducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(aurxApi.middleware),
    preloadedState,
  });
}

export const store = createAppStore();

export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
