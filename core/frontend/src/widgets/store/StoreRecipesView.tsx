import { useEffect, useRef, useState } from 'react'

import {
  type LocalRecipe,
  localRecipes,
  RecipePreview,
  validateRecipe,
} from '@/features/catalog-recipes'
import { EmptyState, Icon, PillButton } from '@/shared/ui'

import { RecipeSourceReview } from './RecipeSourceReview'
import { RecipeReadiness } from './RecipeReadiness'

export function StoreRecipesView({
  back,
  recipes = localRecipes,
}: {
  back: () => void
  recipes?: readonly LocalRecipe[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const reviewRef = useRef<HTMLButtonElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const recipe = recipes.find((item) => item.id === selected)
  const result = recipe && validateRecipe(recipe.source)
  useEffect(() => {
    if (!reviewing) (reviewRef.current ?? backRef.current)?.focus()
  }, [reviewing])
  if (reviewing && result && 'recipe' in result)
    return <RecipeReadiness recipe={result.recipe} back={() => setReviewing(false)} />
  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-4">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <header>
        <h2 className="text-title-large font-semibold">Recipes</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          Curated local collections to review. Package availability and installed status are unknown
          until you review this server.
        </p>
      </header>
      {recipes.length === 0 ? (
        <EmptyState
          title="No local recipes"
          message="No curated recipes are supplied with this Store."
        />
      ) : (
        <>
          <section className="space-y-2">
            <h3 className="text-title-medium font-semibold">Choose a collection</h3>
            <div role="group" aria-label="Local recipes" className="flex flex-wrap gap-2">
              {recipes.map((item) => (
                <PillButton
                  key={item.id}
                  className="max-w-full wrap-anywhere whitespace-normal"
                  tone={item.id === selected ? 'primary' : 'neutral'}
                  aria-pressed={item.id === selected}
                  onClick={() => setSelected(item.id)}
                >
                  {item.label}
                </PillButton>
              ))}
            </div>
          </section>
          {result && 'recipe' in result && (
            <PillButton ref={reviewRef} onClick={() => setReviewing(true)}>
              Review on this server
            </PillButton>
          )}
          {recipe && result && 'recipe' in result && (
            <RecipeSourceReview key={recipe.id} entry={recipe} />
          )}
          <RecipePreview source={recipe ? recipe.source : null} />
        </>
      )}
    </div>
  )
}
