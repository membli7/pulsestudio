import { createContext, useContext } from 'react';

export const PublishingContext = createContext('local-browser');
export const usePublishingMode = () => useContext(PublishingContext);
