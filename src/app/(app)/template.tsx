"use client";

import { motion } from "motion/react";

export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      className="flex min-w-0 flex-col gap-5"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </motion.div>
  );
}
