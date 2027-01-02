import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <VStack align="center" justify="center" className="min-h-screen bg-muted p-6">
      <Card padding={0} className="w-full max-w-md rounded-2xl border-border bg-card p-8 text-center shadow-subtle">
        <VStack align="center" gap={3}>
          <Heading level={1} className="text-4xl font-bold text-foreground">
            404
          </Heading>
          <Text as="p" className="text-xl text-muted-foreground">
            Oops! Page not found
          </Text>
          <Button asChild variant="link" className="mt-1 text-primary underline hover:text-primary/90">
            <a href="/">Return to Home</a>
          </Button>
        </VStack>
      </Card>
    </VStack>
  );
};

export default NotFound;
